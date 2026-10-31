################################################################################
# VPC (06 §3): public subnets for the ALB and the task, private subnets for RDS.
# No NAT gateway and no VPC endpoints: the task reaches ECR / SSM / CloudWatch
# through its public IP.
################################################################################

module "vpc" {
  source  = "terraform-aws-modules/vpc/aws"
  version = "6.7.3"

  name = local.name
  cidr = var.vpc_cidr
  azs  = var.azs

  public_subnets  = var.public_subnet_cidrs
  private_subnets = var.private_subnet_cidrs

  enable_nat_gateway = false
  enable_vpn_gateway = false

  enable_dns_hostnames = true
  enable_dns_support   = true
}

################################################################################
# Security groups (06 §3)
################################################################################

module "alb_sg" {
  source  = "terraform-aws-modules/security-group/aws"
  version = "6.0.0"

  name        = "${local.name}-alb"
  description = "ALB: HTTP and HTTPS from anywhere. 443 has no listener so HTTPS is refused at once"
  vpc_id      = module.vpc.vpc_id

  ingress_rules = {
    http = {
      description = "HTTP from anywhere"
      from_port   = 80
      to_port     = 80
      cidr_ipv4   = "0.0.0.0/0"
    }
    https = {
      description = "HTTPS from anywhere (no listener: the connection fails fast, 06 section 8 check 3)"
      from_port   = 443
      to_port     = 443
      cidr_ipv4   = "0.0.0.0/0"
    }
  }

  egress_rules = {
    nginx = {
      description = "To the nginx container in the VPC"
      from_port   = 80
      to_port     = 80
      cidr_ipv4   = var.vpc_cidr
    }
  }
}

module "ecs_sg" {
  source  = "terraform-aws-modules/security-group/aws"
  version = "6.0.0"

  name        = "${local.name}-ecs"
  description = "ECS task: port 80 from the ALB only"
  vpc_id      = module.vpc.vpc_id

  ingress_rules = {
    alb = {
      description                  = "HTTP from the ALB"
      from_port                    = 80
      to_port                      = 80
      referenced_security_group_id = module.alb_sg.id
    }
  }

  egress_rules = {
    all = {
      description = "ECR, SSM, CloudWatch Logs, RDS and the external AI API"
      ip_protocol = "-1"
      cidr_ipv4   = "0.0.0.0/0"
    }
  }
}

module "rds_sg" {
  source  = "terraform-aws-modules/security-group/aws"
  version = "6.0.0"

  name        = "${local.name}-rds"
  description = "RDS: PostgreSQL from the ECS task only"
  vpc_id      = module.vpc.vpc_id

  ingress_rules = {
    ecs = {
      description                  = "PostgreSQL from the ECS task"
      from_port                    = local.database_port
      to_port                      = local.database_port
      referenced_security_group_id = module.ecs_sg.id
    }
  }
}
