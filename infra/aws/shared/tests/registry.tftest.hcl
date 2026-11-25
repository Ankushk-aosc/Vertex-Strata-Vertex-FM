mock_provider "aws" {
  override_during = plan

  mock_resource "aws_iam_openid_connect_provider" {
    defaults = {
      arn = "arn:aws:iam::123456789012:oidc-provider/token.actions.githubusercontent.com"
    }
  }
}

variables {
  aws_account_id         = "123456789012"
  github_publish_subject = "repo:example/vertex:ref:refs/heads/main"
}

run "publish_role_and_registry" {
  command = plan

  assert {
    condition = (
      length(aws_ecr_repository.images) == 2 &&
      alltrue([
        for repo in aws_ecr_repository.images :
        repo.image_tag_mutability == "IMMUTABLE" && one(repo.image_scanning_configuration).scan_on_push
      ])
    )
    error_message = "Both release repositories must use immutable tags and scan on push."
  }

  assert {
    condition = (
      one(jsondecode(aws_iam_role.publish.assume_role_policy).Statement).Condition.StringEquals["token.actions.githubusercontent.com:sub"] ==
      "repo:example/vertex:ref:refs/heads/main"
    )
    error_message = "Publication must trust the exact main branch subject."
  }
}

run "existing_oidc_provider_is_reused" {
  command = plan

  variables {
    existing_github_oidc_provider_arn = "arn:aws:iam::123456789012:oidc-provider/token.actions.githubusercontent.com"
  }

  assert {
    condition = (
      length(aws_iam_openid_connect_provider.github) == 0 &&
      output.github_oidc_provider_arn == var.existing_github_oidc_provider_arn
    )
    error_message = "An explicitly supplied OIDC provider must be reused."
  }
}
