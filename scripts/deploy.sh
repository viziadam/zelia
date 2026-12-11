#!/bin/sh
# Runs on the server (called by CI and usable manually): build, migrate, restart.
set -eu
cd "$(dirname "$0")/.."
docker compose --profile proxy build
docker compose up -d postgres
# Database migration runs in a one-off container once the `migrate` service exists (added with the Prisma schema, S0.5).
if docker compose config --services | grep -qx migrate; then
  docker compose run --rm migrate
fi
docker compose --profile proxy up -d
docker compose --profile proxy ps
