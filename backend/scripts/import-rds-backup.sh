#!/usr/bin/env bash
# Run ON the EC2 instance (same VPC as RDS). Example:
#   cd ~/ar/backend && bash scripts/import-rds-backup.sh ../../vject_ar_backup_rds.sql
set -euo pipefail

SQL_FILE="${1:?Usage: $0 path/to/vject_ar_backup_rds.sql}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [[ -f .env ]]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi

: "${DB_HOST:?}"
: "${DB_USERNAME:?}"
: "${DB_PASSWORD:?}"
DB_PORT="${DB_PORT:-3306}"
DB_NAME="${DB_NAME:-vjectar}"
CA="${DB_SSL_CA:-certs/global-bundle.pem}"

echo "[import] $DB_USERNAME@$DB_HOST:$DB_PORT/$DB_NAME"
mysql -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USERNAME" -p"$DB_PASSWORD" \
  --ssl-ca="$CA" --ssl-mode=VERIFY_IDENTITY \
  --default-character-set=utf8mb4 \
  "$DB_NAME" < "$SQL_FILE"

mysql -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USERNAME" -p"$DB_PASSWORD" \
  --ssl-ca="$CA" --ssl-mode=VERIFY_IDENTITY \
  -e "USE \`$DB_NAME\`; SHOW TABLES; SELECT COUNT(*) AS users FROM users;"

echo "[import] done"
