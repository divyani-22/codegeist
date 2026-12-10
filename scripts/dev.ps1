# One-command local dev on Windows: agent (http://localhost:8000, auth bypass) + UI preview (http://localhost:5173).
# Usage:  powershell -ExecutionPolicy Bypass -File scripts\dev.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$agent = Join-Path $root 'agent-backend'
if (-not (Test-Path "$agent\.venv")) {
  py -3 -m venv "$agent\.venv"
  & "$agent\.venv\Scripts\python.exe" -m pip install -q -r "$agent\requirements.txt"
}
if (-not (Test-Path "$root\forge-app\static\ui\node_modules")) { npm --prefix "$root\forge-app\static\ui" install }
$env:ENVIRONMENT = 'development'; $env:ALLOW_INSECURE_DEV = 'true'; $env:FORGE_APP_ID = 'local-dev'
$p = Start-Process -PassThru -NoNewWindow -FilePath "$agent\.venv\Scripts\python.exe" -WorkingDirectory $agent `
  -ArgumentList '-m','uvicorn','app.main:app','--port','8000'
try { npm --prefix "$root\forge-app\static\ui" run dev -- --open } finally { Stop-Process -Id $p.Id -ErrorAction SilentlyContinue }
