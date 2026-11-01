################################################################################
# Secrets in SSM Parameter Store (06 §4). Values are generated here and never
# written in .tf / .tfvars; they live only in SSM and in the local state.
################################################################################

resource "random_password" "database" {
  length  = 32
  special = false
}

resource "random_password" "jwt_secret_key" {
  length  = 64
  special = false
}

resource "aws_ssm_parameter" "database_password" {
  name  = "${local.ssm_path}/database-password"
  type  = "SecureString"
  tier  = "Standard"
  value = random_password.database.result
}

resource "aws_ssm_parameter" "jwt_secret_key" {
  name  = "${local.ssm_path}/jwt-secret-key"
  type  = "SecureString"
  tier  = "Standard"
  value = random_password.jwt_secret_key.result
}

# Parameters put by hand by the operator, not managed here (06 §4):
# - anthropic-api-key: the Claude API key for AI extraction (06 §11, ADR-008)
# - oneoff/*: put just before FN-02 / FN-03 runs and deleted right after
locals {
  anthropic_api_key_parameter_arn = "arn:aws:ssm:${local.region}:${local.account_id}:parameter${local.ssm_path}/anthropic-api-key"

  oneoff_input_parameter_arns = {
    initial-users = "arn:aws:ssm:${local.region}:${local.account_id}:parameter${local.ssm_path}/oneoff/initial-users"
    user-admin    = "arn:aws:ssm:${local.region}:${local.account_id}:parameter${local.ssm_path}/oneoff/user-admin"
  }

  # Granted ssm:GetParameters on the task execution role
  task_exec_ssm_parameter_arns = concat(
    [
      aws_ssm_parameter.database_password.arn,
      aws_ssm_parameter.jwt_secret_key.arn,
      local.anthropic_api_key_parameter_arn,
    ],
    values(local.oneoff_input_parameter_arns),
  )
}
