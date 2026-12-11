#!/bin/sh
# Runs on the server (called by CI and usable manually): build and (re)start the stack.
# The `migrate` service applies database migrations before app and worker start.
set -eu
cd "$(dirname "$0")/.."
docker compose --profile proxy build
docker compose --profile proxy up -d
docker compose --profile proxy ps
