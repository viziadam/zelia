#!/bin/sh
# Restores a database backup into the running stack. Usage: scripts/restore.sh <backup file name>
# (names are listed in Admin -> Settings -> Backup, or with: docker compose run --rm --no-deps app ls /backups).
# The current database content is REPLACED. Take a fresh backup first if there is anything to keep.
set -eu
cd "$(dirname "$0")/.."
file="${1:?usage: scripts/restore.sh shop-YYYYMMDD-HHMMSS.dump}"
case "$file" in */*|*..*) echo "give the file name only, not a path" >&2; exit 1 ;; esac
printf 'This replaces the whole database with %s. Type "restore" to continue: ' "$file"
read -r answer
[ "$answer" = "restore" ] || { echo "cancelled"; exit 1; }

docker compose --profile proxy stop app worker
# Drop and recreate the schema, then load the dump (run inside the app image, which has pg_restore 16).
docker compose run --rm --no-deps -T app sh -c '
  set -eu
  test -f "/backups/'"$file"'" || { echo "no such backup: '"$file"'" >&2; exit 1; }
  export PGHOST=postgres PGUSER="${POSTGRES_USER:-shop}" PGPASSWORD="${POSTGRES_PASSWORD:-shop}" PGDATABASE="${POSTGRES_DB:-shop}"
  psql -v ON_ERROR_STOP=1 -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"
  pg_restore --no-owner --exit-on-error --dbname="$PGDATABASE" "/backups/'"$file"'"
'
docker compose --profile proxy up -d
echo "restored from $file"
