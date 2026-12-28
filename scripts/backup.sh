#!/usr/bin/env sh
# Dump the production database to backups/; also upload it when BACKUP_S3 is set
# (e.g. BACKUP_S3=s3://my-bucket/backups).
set -eu
cd "$(dirname "$0")/.."
mkdir -p backups
file="backups/cardgame-$(date +%Y%m%d-%H%M%S).dump"
docker compose -f compose.prod.yaml exec -T db pg_dump -U cardgame -Fc cardgame >"$file.part"
mv "$file.part" "$file"
echo "Saved $file"
if [ -n "${BACKUP_S3:-}" ]; then
  aws s3 cp "$file" "$BACKUP_S3/"
fi
