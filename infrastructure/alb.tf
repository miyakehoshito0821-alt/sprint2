################################################################################
# ALB (06 §1, §3): HTTP listener on 80 only. Port 443 is open in the security
# group but has no listener, so HTTPS connections are refused immediately.
################################################################################

module "alb" {
  source  = "terraform-aws-modules/alb/aws"
  version = "10.5.1"

  name               = "${local.name}-alb"
  load_balancer_type = "application"
  vpc_id             = module.vpc.vpc_id
  subnets            = module.vpc.public_subnets

  create_security_group = false
  security_groups       = [module.alb_sg.id]

  idle_timeout               = 130
  enable_deletion_protection = false

  listeners = {
    http = {
      port     = 80
      protocol = "HTTP"
      forward = {
        target_group_key = "app"
      }
    }
  }

  target_groups = {
    app = {
      name        = "${local.name}-app"
      protocol    = "HTTP"
      port        = 80
      target_type = "ip"

      # Lets in-flight requests (up to 130 s, N-03) finish within the 2-minute Spot notice
      deregistration_delay = 120

      health_check = {
        enabled  = true
        path     = "/api/health"
        interval = 30
        matcher  = "200"
      }

      # The ECS service registers the task IPs
      create_attachment = false
    }
  }
}
