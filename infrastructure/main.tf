data "aws_caller_identity" "current" {}

data "aws_region" "current" {}

locals {
  name     = "${var.project}-${var.environment}"
  ssm_path = "/${var.project}/${var.environment}"

  account_id = data.aws_caller_identity.current.account_id
  region     = data.aws_region.current.region

  database_name = "minutes_todo"
  database_user = "app_user"
  database_port = 5432
}
