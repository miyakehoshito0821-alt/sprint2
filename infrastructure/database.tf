################################################################################
# RDS PostgreSQL 18 (06 §1, §6): db.t4g.micro, Single-AZ, gp3 20GB, private.
# PostgreSQL 18 x db.t4g.micro x gp3 is orderable in ap-northeast-1 (checked
# 2026-10-29 with describe-orderable-db-instance-options), so the 06 §2
# fallback is not needed.
################################################################################

module "db" {
  source  = "terraform-aws-modules/rds/aws"
  version = "7.2.2"

  identifier = "${local.name}-db"

  engine                     = "postgres"
  engine_version             = "18"
  auto_minor_version_upgrade = true
  instance_class             = "db.t4g.micro"

  allocated_storage     = 20
  max_allocated_storage = 0
  storage_type          = "gp3"
  storage_encrypted     = true

  db_name  = local.database_name
  username = local.database_user
  port     = local.database_port

  manage_master_user_password = false
  password_wo                 = random_password.database.result
  password_wo_version         = 1

  multi_az               = false
  publicly_accessible    = false
  create_db_subnet_group = true
  db_subnet_group_name   = "${local.name}-db"
  subnet_ids             = module.vpc.private_subnets
  vpc_security_group_ids = [module.rds_sg.id]

  # Default parameter group of postgres18; no option group for PostgreSQL
  create_db_parameter_group = false
  create_db_option_group    = false

  # 03:00-04:00 JST; maintenance right after it (04:30-05:30 JST, Monday).
  # 1 day: the Free Plan account refuses 7 (FreeTierRestrictionError, ADR-007)
  backup_retention_period = 1
  backup_window           = "18:00-19:00"
  maintenance_window      = "Sun:19:30-Sun:20:30"

  deletion_protection              = true
  skip_final_snapshot              = false
  final_snapshot_identifier_prefix = "${local.name}-db-final"
}
