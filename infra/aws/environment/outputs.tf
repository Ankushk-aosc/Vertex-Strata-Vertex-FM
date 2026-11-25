output "load_balancer" {
  description = "Create DNS aliases for the Strata and API hosts after approval."
  value       = { dns_name = aws_lb.main.dns_name, zone_id = aws_lb.main.zone_id }
}

output "deploy_role_arn" {
  value = aws_iam_role.deploy.arn
}

output "ecs" {
  value = {
    cluster             = aws_ecs_cluster.main.name
    services            = { for name, service in aws_ecs_service.app : name => service.name }
    task_definitions    = { for name, task in aws_ecs_task_definition.bootstrap : name => task.arn }
    private_subnets     = [for subnet in aws_subnet.private : subnet.id]
    task_security_group = aws_security_group.app.id
  }
}

output "database" {
  value = {
    address           = aws_db_instance.main.address
    port              = aws_db_instance.main.port
    master_secret_arn = aws_db_instance.main.master_user_secret[0].secret_arn
  }
}

output "runtime_secrets" {
  value = {
    app       = aws_secretsmanager_secret.app.arn
    migration = aws_secretsmanager_secret.migration.arn
  }
}
