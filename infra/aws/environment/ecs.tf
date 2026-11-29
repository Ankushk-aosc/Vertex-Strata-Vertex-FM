locals {
  ecs_arn_prefix = "arn:${data.aws_partition.current.partition}:ecs:${var.aws_region}:${var.aws_account_id}"
  ecr_registry   = "${var.aws_account_id}.dkr.ecr.${var.aws_region}.${data.aws_partition.current.dns_suffix}"

  app_environment = merge(var.runtime_environment, {
    NODE_ENV             = "production"
    PORT                 = "3000"
    LOG_LEVEL            = "info"
    REDIS_URL            = "rediss://${aws_elasticache_replication_group.main.primary_endpoint_address}:6379"
    S3_ENDPOINT          = "https://s3.${var.aws_region}.${data.aws_partition.current.dns_suffix}"
    S3_REGION            = var.aws_region
    S3_BUCKET_QUARANTINE = aws_s3_bucket.documents["quarantine"].bucket
    S3_BUCKET_DOCS       = aws_s3_bucket.documents["docs"].bucket
    OIDC_ISSUER          = "https://${var.hosts.auth}/realms/vertex"
    OIDC_AUDIENCE        = "vertex-api"
    STRATA_APP_URL       = "https://${var.hosts.strata}"
    FM_APP_URL           = "https://${var.hosts.fm}"
    CLAMAV_HOST          = var.clamav_host
  })

  web_environment = {
    STRATA_APP_URL = "https://${var.hosts.strata}"
    FM_APP_URL     = "https://${var.hosts.fm}"
    API_BASE_URL   = "https://${var.hosts.api}/api/v1"
    AUTH_BASE_URL  = "https://${var.hosts.auth}"
    OIDC_REALM     = "vertex"
    OIDC_CLIENT_ID = "vertex-strata"
  }

  app_secrets = toset([
    "DATABASE_URL", "SMTP_URL", "CURSOR_SECRET", "LOCAL_MASTER_KEY",
    "PAYLINK_SIGNING_KEY", "PAYMENTS_WEBHOOK_SECRET", "COLLECTIONS_WEBHOOK_SECRET",
    "RESIDENT_APP_WEBHOOK_SECRET", "KEYCLOAK_ADMIN_CLIENT_SECRET"
  ])

  tasks = {
    api = {
      repository  = "vertex-api", execution = "app", port = 3000
      environment = merge(local.app_environment, { ROLE = "api" })
      secrets     = { for key in local.app_secrets : key => "${aws_secretsmanager_secret.app.arn}:${key}::" }
      command     = null
      health      = "wget -q -O /dev/null http://127.0.0.1:3000/healthz"
    }
    worker = {
      repository  = "vertex-api", execution = "app", port = null
      environment = merge(local.app_environment, { ROLE = "worker" })
      secrets     = { for key in local.app_secrets : key => "${aws_secretsmanager_secret.app.arn}:${key}::" }
      command     = null
      health      = null
    }
    web = {
      repository  = "vertex-strata-web", execution = "web", port = 80
      environment = local.web_environment
      secrets     = {}
      command     = null
      health      = "wget -q -O /dev/null http://127.0.0.1/healthz"
    }
    migration = {
      repository  = "vertex-api", execution = "migration", port = null
      environment = { NODE_ENV = "production" }
      secrets     = { DATABASE_MIGRATOR_URL = aws_secretsmanager_secret.migration.arn }
      command     = ["node", "scripts/migrate.mjs", "up"]
      health      = null
    }
  }
}

resource "aws_secretsmanager_secret" "app" {
  name = "${local.name}/app"
}

resource "aws_secretsmanager_secret" "migration" {
  name = "${local.name}/migration-database-url"
}

resource "aws_cloudwatch_log_group" "tasks" {
  name              = "/ecs/${local.name}"
  retention_in_days = var.environment == "dev" ? 14 : 30
}

resource "aws_ecs_cluster" "main" {
  name = local.name
}

resource "aws_ecs_task_definition" "bootstrap" {
  for_each                 = local.tasks
  family                   = "${local.name}-${each.key}"
  network_mode             = "awsvpc"
  requires_compatibilities = ["FARGATE"]
  cpu                      = 256
  memory                   = 512
  execution_role_arn       = aws_iam_role.execution[each.value.execution].arn
  task_role_arn            = each.value.execution == "app" ? aws_iam_role.documents.arn : null

  runtime_platform {
    operating_system_family = "LINUX"
    cpu_architecture        = "X86_64"
  }

  # Services start at zero tasks. CD replaces this reserved tag with a verified digest before scaling up.
  container_definitions = jsonencode([merge({
    name        = each.key
    image       = "${local.ecr_registry}/${each.value.repository}:bootstrap"
    essential   = true
    environment = [for name, value in each.value.environment : { name = name, value = value }]
    secrets     = [for name, value in each.value.secrets : { name = name, valueFrom = value }]
    logConfiguration = {
      logDriver = "awslogs"
      options = {
        awslogs-group         = aws_cloudwatch_log_group.tasks.name
        awslogs-region        = var.aws_region
        awslogs-stream-prefix = each.key
      }
    }
    }, each.value.port == null ? {} : {
    portMappings = [{ containerPort = each.value.port, protocol = "tcp" }]
    }, each.value.health == null ? {} : {
    healthCheck = {
      command     = ["CMD-SHELL", each.value.health]
      interval    = 15
      retries     = 3
      startPeriod = 30
      timeout     = 5
    }
  }, each.value.command == null ? {} : { command = each.value.command })])
}

resource "aws_ecs_service" "app" {
  for_each                           = toset(["api", "worker", "web"])
  name                               = "${local.name}-${each.key}"
  cluster                            = aws_ecs_cluster.main.arn
  task_definition                    = aws_ecs_task_definition.bootstrap[each.key].arn
  desired_count                      = 0
  launch_type                        = "FARGATE"
  deployment_minimum_healthy_percent = 100
  deployment_maximum_percent         = 200
  health_check_grace_period_seconds  = each.key == "worker" ? null : 60

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  network_configuration {
    subnets          = [for subnet in aws_subnet.private : subnet.id]
    security_groups  = [aws_security_group.app.id]
    assign_public_ip = false
  }

  dynamic "load_balancer" {
    for_each = each.key == "worker" ? [] : [aws_lb_target_group.app[each.key].arn]
    content {
      target_group_arn = load_balancer.value
      container_name   = each.key
      container_port   = local.tasks[each.key].port
    }
  }

  lifecycle {
    ignore_changes = [task_definition, desired_count]
  }

  depends_on = [aws_iam_role_policy.execution, aws_lb_listener_rule.app, aws_route_table_association.private]
}
