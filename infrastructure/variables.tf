variable "project" {
  description = "Project name used as the prefix of every resource name"
  type        = string
  default     = "salt-sprint2"
}

variable "environment" {
  description = "Environment name used in resource names and the SSM path (06 §0: prod)"
  type        = string
}

variable "region" {
  description = "AWS region (06 §0: the account is a conventional Free Plan account working in Tokyo)"
  type        = string
}

variable "azs" {
  description = "Two availability zones for the ALB and the DB subnet group (06 §3)"
  type        = list(string)

  validation {
    condition     = length(var.azs) == 2
    error_message = "Exactly two availability zones are expected."
  }
}

variable "vpc_cidr" {
  description = "CIDR block of the VPC"
  type        = string
}

variable "public_subnet_cidrs" {
  description = "Public subnets (ALB and the ECS task), one per AZ"
  type        = list(string)
}

variable "private_subnet_cidrs" {
  description = "Private subnets (RDS), one per AZ"
  type        = list(string)
}

variable "desired_count" {
  description = "Number of running app tasks. Set 0 and apply to stop the service"
  type        = number

  validation {
    condition     = var.desired_count >= 0 && var.desired_count <= 1
    error_message = "06 §1 runs a single task: desired_count must be 0 or 1."
  }
}

variable "frontend_image_tag" {
  description = "Tag (commit SHA) of the frontend (nginx) image in ECR. Set it to the tag that is currently deployed"
  type        = string
}

variable "backend_image_tag" {
  description = "Tag (commit SHA) of the backend (FastAPI) image in ECR. Set it to the tag that is currently deployed"
  type        = string
}

variable "openai_api_key_registered" {
  description = "Pass OPENAI_API_KEY to the backend. Keep false until 02 §6 #5 is approved and the parameter has been put by hand (06 §4)"
  type        = bool
  default     = false
}

variable "log_level" {
  description = "LOG_LEVEL of the backend (06 §4)"
  type        = string
  default     = "INFO"
}

variable "github_oidc_subject_prefix" {
  description = "Prefix of the OIDC sub claim of the repository allowed to assume the OIDC roles (06 §3). Repositories created on or after 2026-07-15 emit the immutable form repo:<owner>@<owner id>/<repo>@<repo id>; read it with `gh api repos/<owner>/<repo>/actions/oidc/customization/sub` (sub_claim_prefix)"
  type        = string
}

variable "notification_email" {
  description = "E-mail address for alarms and budget notifications. Not committed: pass it as TF_VAR_notification_email"
  type        = string
}

variable "monthly_budget_usd" {
  description = "Monthly cost budget in USD (06 §9)"
  type        = number
  default     = 60
}
