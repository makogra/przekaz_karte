#!/usr/bin/env sh
# Replace the production database with a dump: scripts/restore.sh backups/<file>.dump
set -eu
[ $# -eq 1 ] && [ -f "$1" ] || { echo "Usage: $0 <file.dump>" >&2; exit 1; }
file=$(realpath "$1")
cd "$(dirname "$0")/.."
dc="docker compose -f compose.prod.yaml"
$dc stop app
$dc exec -T db pg_restore -U cardgame -d cardgame --clean --if-exists --single-transaction <"$file"
$dc start app
echo "Restored $file"
