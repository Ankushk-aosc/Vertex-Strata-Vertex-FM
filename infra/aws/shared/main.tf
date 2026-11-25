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

variable "aws_account_id" {
  type = string
}

variable "aws_region" {
  type    = string
  default = "ap-southeast-2"
}

variable "existing_github_oidc_provider_arn" {
  description = "GitHub OIDC provider already registered in this account, if any."
  type        = string
  default     = null
}

variable "github_publish_subject" {
  description = "Exact GitHub OIDC sub for this repository's main branch, with immutable IDs if enabled."
  type        = string

  validation {
    condition     = can(regex("^repo:[a-zA-Z0-9_.@-]+/[a-zA-Z0-9_.@-]+:ref:refs/heads/main$", var.github_publish_subject))
    error_message = "Use an exact GitHub repository and main branch subject."
  }
}

provider "aws" {
  region              = var.aws_region
  allowed_account_ids = [var.aws_account_id]
}

resource "aws_ecr_repository" "images" {
  for_each = toset(["vertex-api", "vertex-strata-web"])

  name                 = each.key
  image_tag_mutability = "IMMUTABLE"
  force_delete         = false

  image_scanning_configuration {
    scan_on_push = true
  }
}

resource "aws_iam_openid_connect_provider" "github" {
  count          = var.existing_github_oidc_provider_arn == null ? 1 : 0
  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]
}

locals {
  github_provider_arn = var.existing_github_oidc_provider_arn == null ? aws_iam_openid_connect_provider.github[0].arn : var.existing_github_oidc_provider_arn
}

resource "aws_iam_role" "publish" {
  name = "vertex-strata-github-publish"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Action    = "sts:AssumeRoleWithWebIdentity"
      Principal = { Federated = local.github_provider_arn }
      Condition = {
        StringEquals = {
          "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
          "token.actions.githubusercontent.com:sub" = var.github_publish_subject
        }
      }
    }]
  })
}

resource "aws_iam_role_policy" "publish" {
  role = aws_iam_role.publish.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = "ecr:GetAuthorizationToken", Resource = "*" },
      {
        Effect = "Allow"
        Action = [
          "ecr:BatchCheckLayerAvailability", "ecr:BatchGetImage", "ecr:CompleteLayerUpload",
          "ecr:DescribeImages", "ecr:DescribeImageScanFindings", "ecr:GetDownloadUrlForLayer",
          "ecr:InitiateLayerUpload", "ecr:PutImage", "ecr:UploadLayerPart"
        ]
        Resource = [for repo in aws_ecr_repository.images : repo.arn]
      }
    ]
  })
}

output "github_oidc_provider_arn" {
  value = local.github_provider_arn
}

output "github_publish_role_arn" {
  value = aws_iam_role.publish.arn
}

output "repository_urls" {
  value = { for name, repository in aws_ecr_repository.images : name => repository.repository_url }
}
