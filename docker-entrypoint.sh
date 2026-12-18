#!/bin/sh
set -e

echo "[entrypoint] Applying database migrations…"
npx prisma migrate deploy

# Register slash commands automatically on first boot when requested.
if [ "${AUTO_REGISTER_COMMANDS:-false}" = "true" ]; then
  echo "[entrypoint] Registering slash commands…"
  node src/scripts/registerCommands.js || echo "[entrypoint] Command registration failed; continuing startup."
fi

echo "[entrypoint] Starting NEXT'S ERA…"
exec "$@"
