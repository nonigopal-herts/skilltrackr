#!/usr/bin/env bash
# Native development backend; DB stays in its existing Docker container.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
if [[ ! -x backend/node_modules/.bin/ts-node ]]; then
  echo "Install backend dependencies first: cd backend && npm install --no-package-lock --no-audit --no-fund" >&2
  exit 1
fi
# Derive connection values from the running DB without printing credentials.
DATABASE_URL="$(docker compose exec -T db sh -c 'printf "%s\000%s\000%s" "$POSTGRES_USER" "$POSTGRES_PASSWORD" "$POSTGRES_DB"' | python3 -c 'import sys,urllib.parse as u; fields=sys.stdin.buffer.read().decode().split("\0"); assert len(fields)==3 and all(fields), "missing DB configuration"; a,b,c=(u.quote(x,safe="") for x in fields); print("postgres://"+a+":"+b+"@127.0.0.1:5432/"+c)')"
export DATABASE_URL
export MODULE_EMBEDDING_URL="${MODULE_EMBEDDING_URL:-http://127.0.0.1:8002}"
export UPLOAD_DIR="${UPLOAD_DIR:-$HOME/.local/share/skilltrackr/uploads}"
export PROFILE_PIC_DIR="${PROFILE_PIC_DIR:-$HOME/.local/share/skilltrackr/profile_pics}"
export JWT_SECRET="${JWT_SECRET:-$(python3 -c 'import secrets; print(secrets.token_hex(32))')}"
export CORS_ORIGINS="${CORS_ORIGINS:-http://localhost:5173,http://127.0.0.1:5173}"
mkdir -p "$UPLOAD_DIR" "$PROFILE_PIC_DIR"
cd backend
if [[ "${1:-}" == "--seed-catalogue" || "${1:-}" == "--seed-legacy" ]]; then
  exec ./node_modules/.bin/ts-node --transpile-only src/seed.ts
fi
exec ./node_modules/.bin/ts-node --transpile-only src/server.ts
