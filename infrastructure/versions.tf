# State is kept locally on the operator's machine (no backend block).
# terraform.tfstate holds the generated passwords: never commit it (.gitignore).
terraform {
  required_version = ">= 1.16"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.71"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.9"
    }
  }
}

# Credentials come from the environment: AWS_PROFILE=bootcamp (IAM user sprint2, 06 §0).
provider "aws" {
  region = var.region

  default_tags {
    tags = {
      Project     = var.project
      Environment = var.environment
      ManagedBy   = "terraform"
    }
  }
}
