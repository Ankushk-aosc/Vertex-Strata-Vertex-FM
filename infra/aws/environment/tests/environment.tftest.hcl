mock_provider "aws" {
  override_during = plan

  mock_data "aws_availability_zones" {
    defaults = {
      names = ["ap-southeast-2a", "ap-southeast-2b", "ap-southeast-2c"]
    }
  }

  mock_data "aws_partition" {
    defaults = {
      partition  = "aws"
      dns_suffix = "amazonaws.com"
    }
  }
}

variables {
  aws_account_id = "123456789012"
  environment    = "dev"
  vpc_cidr       = "10.30.0.0/16"
  hosts = {
    strata = "strata.dev.example.com"
    fm     = "fm.dev.example.com"
    api    = "api.dev.example.com"
    auth   = "auth.dev.example.com"
  }
  certificate_arn          = "arn:aws:acm:ap-southeast-2:123456789012:certificate/00000000-0000-0000-0000-000000000000"
  github_oidc_provider_arn = "arn:aws:iam::123456789012:oidc-provider/token.actions.githubusercontent.com"
  github_deploy_subject    = "repo:example/vertex:environment:dev"
  clamav_host              = "clamav.dev.example.com:3310"
}

run "dev_plans_private_bootstrap" {
  command = plan

  assert {
    condition = (
      length(aws_nat_gateway.main) == 1 &&
      length(aws_subnet.private) == 2 &&
      !aws_db_instance.main.publicly_accessible &&
      aws_db_instance.main.storage_encrypted &&
      aws_elasticache_replication_group.main.transit_encryption_mode == "required"
    )
    error_message = "Dev must use private, encrypted data services in a two-zone network."
  }

  assert {
    condition = alltrue([
      for service in aws_ecs_service.app :
      service.desired_count == 0 &&
      !service.network_configuration[0].assign_public_ip &&
      service.deployment_circuit_breaker[0].rollback
    ])
    error_message = "ECS must start scaled to zero with private tasks and circuit-breaker rollback."
  }

  assert {
    condition = (
      jsondecode(aws_iam_role.deploy.assume_role_policy).Statement[0].Condition.StringEquals["token.actions.githubusercontent.com:sub"] ==
      "repo:example/vertex:environment:dev"
    )
    error_message = "The deployment role must trust the exact GitHub environment subject."
  }
}

run "demo_plans_redundant_data_services" {
  command = plan

  variables {
    environment           = "demo"
    github_deploy_subject = "repo:example/vertex:environment:demo"
  }

  assert {
    condition = (
      length(aws_nat_gateway.main) == 2 &&
      aws_db_instance.main.multi_az &&
      aws_db_instance.main.deletion_protection &&
      aws_elasticache_replication_group.main.automatic_failover_enabled
    )
    error_message = "Demo must have redundant egress, Multi-AZ RDS, deletion protection, and cache failover."
  }
}

run "wrong_github_environment_is_rejected" {
  command = plan

  variables {
    github_deploy_subject = "repo:example/vertex:environment:staging"
  }

  expect_failures = [var.github_deploy_subject]
}
