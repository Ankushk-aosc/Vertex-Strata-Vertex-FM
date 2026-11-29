resource "aws_db_subnet_group" "main" {
  name       = local.name
  subnet_ids = [for subnet in aws_subnet.private : subnet.id]
}

resource "aws_db_instance" "main" {
  identifier                  = local.name
  db_name                     = "vertex"
  engine                      = "postgres"
  engine_version              = "16"
  instance_class              = "db.t4g.medium"
  username                    = "vertex_admin"
  manage_master_user_password = true
  allocated_storage           = 30
  max_allocated_storage       = 100
  storage_type                = "gp3"
  storage_encrypted           = true
  multi_az                    = var.environment != "dev"
  publicly_accessible         = false
  db_subnet_group_name        = aws_db_subnet_group.main.name
  vpc_security_group_ids      = [aws_security_group.data.id]
  backup_retention_period     = var.environment == "dev" ? 7 : 14
  deletion_protection         = var.environment != "dev"
  skip_final_snapshot         = false
  final_snapshot_identifier   = "${local.name}-final"
  copy_tags_to_snapshot       = true
}

resource "aws_elasticache_subnet_group" "main" {
  name       = local.name
  subnet_ids = [for subnet in aws_subnet.private : subnet.id]
}

resource "aws_elasticache_replication_group" "main" {
  replication_group_id       = local.name
  description                = "Vertex queue and readiness cache"
  engine                     = "valkey"
  node_type                  = "cache.t4g.small"
  num_cache_clusters         = var.environment == "dev" ? 1 : 2
  automatic_failover_enabled = var.environment != "dev"
  multi_az_enabled           = var.environment != "dev"
  subnet_group_name          = aws_elasticache_subnet_group.main.name
  security_group_ids         = [aws_security_group.data.id]
  at_rest_encryption_enabled = true
  transit_encryption_enabled = true
  transit_encryption_mode    = "required"
}

resource "aws_kms_key" "documents" {
  description             = "${local.name} document storage"
  enable_key_rotation     = true
  deletion_window_in_days = 30
}

resource "aws_s3_bucket" "documents" {
  for_each = toset(["quarantine", "docs"])
  bucket   = "${local.name}-${var.aws_account_id}-${var.aws_region}-${each.key}"
}

resource "aws_s3_bucket_public_access_block" "documents" {
  for_each                = aws_s3_bucket.documents
  bucket                  = each.value.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "documents" {
  for_each = aws_s3_bucket.documents
  bucket   = each.value.id

  rule {
    bucket_key_enabled = true

    apply_server_side_encryption_by_default {
      sse_algorithm     = "aws:kms"
      kms_master_key_id = aws_kms_key.documents.arn
    }
  }
}

resource "aws_s3_bucket_cors_configuration" "documents" {
  for_each = aws_s3_bucket.documents
  bucket   = each.value.id

  cors_rule {
    allowed_headers = ["Content-Type"]
    allowed_methods = each.key == "quarantine" ? ["PUT"] : ["GET", "HEAD"]
    allowed_origins = ["https://${var.hosts.strata}", "https://${var.hosts.fm}"]
    expose_headers  = ["ETag"]
    max_age_seconds = 300
  }
}
