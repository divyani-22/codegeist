#!/usr/bin/env bash
# One-command local dev (macOS/Linux): agent on :8000 (auth bypass, dev only) + UI preview on :5173.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
if [ ! -d "$root/agent-backend/.venv" ]; then
  python3 -m venv "$root/agent-backend/.venv"
  "$root/agent-backend/.venv/bin/pip" install -q -r "$root/agent-backend/requirements.txt"
fi
[ -d "$root/forge-app/static/ui/node_modules" ] || npm --prefix "$root/forge-app/static/ui" install
(cd "$root/agent-backend" && ENVIRONMENT=development ALLOW_INSECURE_DEV=true FORGE_APP_ID=local-dev \
  .venv/bin/uvicorn app.main:app --port 8000) &
agent=$!
trap 'kill $agent 2>/dev/null' EXIT
npm --prefix "$root/forge-app/static/ui" run dev
