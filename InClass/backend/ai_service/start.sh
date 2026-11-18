#!/bin/bash
# Starts the InClass AI face service (run by pm2 as "ai-face-service").
#
# No secrets in this file: DATABASE_URL is read from the backend's .env,
# which is git-ignored. Put a different one in ai_service/.env to override.
set -euo pipefail

APP_DIR="/home/ubuntu/Inclass_backend"
cd "$APP_DIR/ai_service"

read_env_var() {
  # Prints KEY's value from an .env file (strips surrounding quotes).
  local key="$1" file="$2"
  [ -f "$file" ] || return 0
  # "|| true": a missing key is normal here, not an error (set -e / pipefail).
  # tr -d '\r': tolerate .env files saved with Windows line endings.
  { grep -E "^${key}=" "$file" || true; } | tail -n 1 | cut -d= -f2- | tr -d '\r' \
    | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//"
}

DATABASE_URL="$(read_env_var DATABASE_URL "$APP_DIR/ai_service/.env")"
if [ -z "$DATABASE_URL" ]; then
  DATABASE_URL="$(read_env_var DATABASE_URL "$APP_DIR/.env")"
fi
if [ -z "$DATABASE_URL" ]; then
  echo "start.sh: DATABASE_URL not found in ai_service/.env or .env" >&2
  exit 1
fi
export DATABASE_URL

source .venv/bin/activate
exec uvicorn app.main:app --host 127.0.0.1 --port 8000