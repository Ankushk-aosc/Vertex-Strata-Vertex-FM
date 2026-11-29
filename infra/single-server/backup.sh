#!/usr/bin/env bash
# Nightly backup of the single server (DEP-02), run by cron at 02:30 UTC (set up by vertex-single-server.yaml).
# Copies to the private backup bucket (30-day expiry):
#   backups/<date>/vertex.dump      pg_dump of the application database (custom format; pg_restore)
#   backups/<date>/keycloak.dump    pg_dump of Keycloak's database (users, MFA devices, client secrets)
#   backups/<date>/env              the server's .env (all secrets; without it the dumps cannot be used)
# Documents are already in S3 (versioned). Restore: docs in infra/single-server/README.md.
set -euo pipefail
cd /opt/vertex
. /etc/vertex-backup.conf
day="$(date -u +%F)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
for db in vertex keycloak; do
  docker compose --env-file .env exec -T db pg_dump -U postgres -Fc "$db" > "$tmp/$db.dump"
  [ -s "$tmp/$db.dump" ] || { echo "backup: empty dump of $db" >&2; exit 1; }
done
cp .env "$tmp/env"
aws s3 cp --recursive --only-show-errors "$tmp" "s3://$BACKUP_BUCKET/backups/$day/"
echo "backup: $(date -u +%FT%TZ) s3://$BACKUP_BUCKET/backups/$day/ ($(du -sh "$tmp" | cut -f1))"
