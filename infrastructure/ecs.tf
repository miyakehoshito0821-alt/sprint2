################################################################################
# ECS (06 §1): one Fargate Spot task in a public subnet running nginx (SPA and
# /api/ proxy) and the FastAPI backend side by side. The frontend is served by
# nginx; there is no S3 / CloudFront.
################################################################################

resource "aws_cloudwatch_log_group" "app" {
  name              = "/ecs/${local.name}"
  retention_in_days = 3
}

module "ecs_cluster" {
  source  = "terraform-aws-modules/ecs/aws//modules/cluster"
  version = "7.6.1"

  name = local.name

  # Container Insights and the exec-command log group are not used (06 §7)
  setting                     = [{ name = "containerInsights", value = "disabled" }]
  configuration               = {}
  create_cloudwatch_log_group = false

  cluster_capacity_providers = ["FARGATE_SPOT"]
  default_capacity_provider_strategy = {
    FARGATE_SPOT = { weight = 1 }
  }
}

locals {
  frontend_image = "${aws_ecr_repository.app["frontend"].repository_url}:${var.frontend_image_tag}"
  backend_image  = "${aws_ecr_repository.app["backend"].repository_url}:${var.backend_image_tag}"

  backend_environment = [
    { name = "DATABASE_HOST", value = module.db.db_instance_address },
    { name = "DATABASE_PORT", value = tostring(local.database_port) },
    { name = "DATABASE_NAME", value = local.database_name },
    { name = "DATABASE_USER", value = local.database_user },
    { name = "COOKIE_SECURE", value = "false" },
    { name = "LOG_LEVEL", value = var.log_level },
    { name = "APP_ENV", value = "production" },
  ]

  backend_secrets = concat(
    [
      { name = "DATABASE_PASSWORD", valueFrom = aws_ssm_parameter.database_password.arn },
      { name = "JWT_SECRET_KEY", valueFrom = aws_ssm_parameter.jwt_secret_key.arn },
    ],
    var.anthropic_api_key_registered ? [{ name = "ANTHROPIC_API_KEY", valueFrom = local.anthropic_api_key_parameter_arn }] : [],
  )

  log_configuration = {
    logDriver = "awslogs"
    options = {
      awslogs-group         = aws_cloudwatch_log_group.app.name
      awslogs-region        = local.region
      awslogs-stream-prefix = "app"
    }
  }
}

################################################################################
# App task definition and roles. The module creates the task definition, the
# task execution role (with ssm:GetParameters on the secrets) and no task role
# (the app calls no AWS API, 06 §3). create_service = false: see the service
# below.
################################################################################

module "ecs_app" {
  source  = "terraform-aws-modules/ecs/aws//modules/service"
  version = "7.6.1"

  name           = "${local.name}-app"
  create_service = false

  cpu    = 512
  memory = 1024
  runtime_platform = {
    cpu_architecture        = "X86_64"
    operating_system_family = "LINUX"
  }

  create_security_group = false
  create_tasks_iam_role = false

  task_exec_iam_role_name            = "${local.name}-task-exec"
  task_exec_iam_role_use_name_prefix = false
  task_exec_ssm_param_arns           = local.task_exec_ssm_parameter_arns

  container_definitions = {
    nginx = {
      image     = local.frontend_image
      essential = true
      portMappings = [{
        name          = "http"
        containerPort = 80
        hostPort      = 80
        protocol      = "tcp"
      }]
      dependsOn = [{
        containerName = "backend"
        condition     = "START"
      }]
      stopTimeout            = 120
      readonlyRootFilesystem = false

      create_cloudwatch_log_group = false
      logConfiguration            = local.log_configuration
    }

    # Port 8000 is reached by nginx over localhost and is not exposed
    backend = {
      image                  = local.backend_image
      essential              = true
      environment            = local.backend_environment
      secrets                = local.backend_secrets
      stopTimeout            = 120
      readonlyRootFilesystem = false

      create_cloudwatch_log_group = false
      logConfiguration            = local.log_configuration
    }
  }
}

# The service is written directly instead of through the module: the module's
# aws_ecs_service always ignores desired_count, and this one must be stopped
# and started by changing var.desired_count and applying.
resource "aws_ecs_service" "app" {
  name            = "${local.name}-app"
  cluster         = module.ecs_cluster.arn
  task_definition = module.ecs_app.task_definition_arn
  desired_count   = var.desired_count

  capacity_provider_strategy {
    capacity_provider = "FARGATE_SPOT"
    weight            = 1
  }
  platform_version = "LATEST"

  network_configuration {
    subnets          = module.vpc.public_subnets
    security_groups  = [module.ecs_sg.id]
    assign_public_ip = true
  }

  load_balancer {
    target_group_arn = module.alb.target_groups["app"].arn
    container_name   = "nginx"
    container_port   = 80
  }
  health_check_grace_period_seconds = 60

  # Rolling update (06 §5): start the new task before stopping the old one
  deployment_minimum_healthy_percent = 100
  deployment_maximum_percent         = 200
  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  depends_on = [module.alb]
}

################################################################################
# One-off tasks FN-01..FN-03 (06 §1): backend image only, started with RunTask
# using the service's subnets and security group. FN-02 / FN-03 read their
# input from an SSM parameter that the operator puts right before the run.
################################################################################

locals {
  oneoff_tasks = {
    migrate = {
      command = ["alembic", "upgrade", "head"]
      secrets = []
    }
    initial-users = {
      command = ["python", "-m", "app.oneoff.initial_users"]
      secrets = [{ name = "ONEOFF_INPUT", valueFrom = local.oneoff_input_parameter_arns["initial-users"] }]
    }
    user-admin = {
      command = ["python", "-m", "app.oneoff.user_admin"]
      secrets = [{ name = "ONEOFF_INPUT", valueFrom = local.oneoff_input_parameter_arns["user-admin"] }]
    }
  }
}

module "ecs_oneoff" {
  source  = "terraform-aws-modules/ecs/aws//modules/service"
  version = "7.6.1"

  for_each = local.oneoff_tasks

  name           = "${local.name}-${each.key}"
  create_service = false

  cpu    = 512
  memory = 1024
  runtime_platform = {
    cpu_architecture        = "X86_64"
    operating_system_family = "LINUX"
  }

  create_security_group     = false
  create_tasks_iam_role     = false
  create_task_exec_iam_role = false
  task_exec_iam_role_arn    = module.ecs_app.task_exec_iam_role_arn

  container_definitions = {
    backend = {
      image                  = local.backend_image
      essential              = true
      command                = each.value.command
      environment            = local.backend_environment
      secrets                = concat(local.backend_secrets, each.value.secrets)
      readonlyRootFilesystem = false

      create_cloudwatch_log_group = false
      logConfiguration = merge(local.log_configuration, {
        options = merge(local.log_configuration.options, { awslogs-stream-prefix = each.key })
      })
    }
  }
}
