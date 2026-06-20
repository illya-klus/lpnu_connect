#!/usr/bin/env bash
# Daily pg_dump → local file → optional S3 upload.
# Run nightly via cron:
#   0 3 * * * /opt/lpnu-connect/scripts/backup-db.sh >> /var/log/lpnu-backup.log 2>&1

set -euo pipefail

cd "$(dirname "$0")/.."

# Load .env.prod so we have $POSTGRES_USER / $POSTGRES_DB / $POSTGRES_PASSWORD.
if [[ -f .env.prod ]]; then
  set -a; source .env.prod; set +a
fi

POSTGRES_DB="${POSTGRES_DB:-lpnu_connect}"
POSTGRES_USER="${POSTGRES_USER:-lpnu_connect}"

STAMP="$(date -u +%Y-%m-%dT%H-%M-%SZ)"
OUT_DIR="${BACKUP_DIR:-/opt/lpnu-connect/backups}"
mkdir -p "$OUT_DIR"
OUT_FILE="$OUT_DIR/lpnu-${STAMP}.sql.gz"

# Dump from inside the postgres container so we don't need a host pg client.
docker exec lpnu_connect_postgres pg_dump \
  --username "$POSTGRES_USER" \
  --dbname   "$POSTGRES_DB" \
  --format   plain \
  --no-owner \
  --no-privileges \
  | gzip -9 > "$OUT_FILE"

echo "wrote $OUT_FILE ($(stat -c%s "$OUT_FILE" 2>/dev/null || stat -f%z "$OUT_FILE") bytes)"

# Retain the most recent 14 days of backups locally.
find "$OUT_DIR" -name "lpnu-*.sql.gz" -mtime +14 -delete || true

# Optional: ship to S3. Set BACKUP_S3_BUCKET in the env to enable.
if [[ -n "${BACKUP_S3_BUCKET:-}" ]]; then
  aws s3 cp "$OUT_FILE" "s3://${BACKUP_S3_BUCKET}/lpnu-connect/$(basename "$OUT_FILE")" \
    --storage-class STANDARD_IA
fi
