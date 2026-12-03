terraform {
  required_version = "~> 1.13"
  backend "s3" {}

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }
}

provider "aws" {
  region              = var.aws_region
  allowed_account_ids = [var.aws_account_id]

  default_tags {
    tags = {
      Project     = "Vertex"
      Environment = var.environment
      ManagedBy   = "Terraform"
    }
  }
}

data "aws_partition" "current" {}

locals {
  name = "vertex-strata-${var.environment}"
  ecr_arns = [
    for name in ["vertex-api", "vertex-strata-web"] :
    "arn:${data.aws_partition.current.partition}:ecr:${var.aws_region}:${var.aws_account_id}:repository/${name}"
  ]
}
