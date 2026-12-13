<#
.SYNOPSIS
  One-command setup for the ModelAudit repo on Windows (PowerShell 5.1+).

.DESCRIPTION
  1. Checks Node 22, Python 3.11+, git
  2. Installs the Forge CLI if missing and runs `forge login` if you are not logged in (interactive)
  3. Installs dependencies, builds the UI and Forge app
  4. Creates the Python venv and runs the backend tests
  5. Writes the Forge app ID into your LOCAL manifest.yml (never commit that change)
  6. Runs the Node tests and `forge lint`
  7. With -Deploy: forge deploy + forge install --upgrade for Jira and Confluence

  Run from the repo root:
    powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
    powershell -ExecutionPolicy Bypass -File scripts\setup.ps1 -Deploy

  No secrets are read, stored or printed. `forge login` is interactive on your machine.
#>
param(
  [switch]$Deploy,
  [string]$AppId   = "68065da4-dde1-4f4d-9cc4-92ed095e0988",
  [string]$Site    = "one-atlas-bjlf.atlassian.net",
  [string]$Backend = "https://modelaudit-agent.onrender.com",
  [string]$Env     = "development"
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$results = New-Object System.Collections.ArrayList

function Step($name) { Write-Host ""; Write-Host "=== $name ===" -ForegroundColor Cyan }
function Ok($msg)    { Write-Host "  OK   $msg" -ForegroundColor Green }
function Warn($msg)  { Write-Host "  WARN $msg" -ForegroundColor Yellow }
function Fail($msg)  { Write-Host "  FAIL $msg" -ForegroundColor Red }
function Record($name, $status) { [void]$results.Add([pscustomobject]@{ Step = $name; Result = $status }) }

# Run an external command, stop with a clear message if it fails.
function Run($label, [scriptblock]$cmd) {
  & $cmd
  if ($LASTEXITCODE -ne 0) { Fail "$label (exit code $LASTEXITCODE)"; Record $label "FAIL"; throw "$label failed" }
  Ok $label; Record $label "PASS"
}

function Have($exe) { return [bool](Get-Command $exe -ErrorAction SilentlyContinue) }

try {
  # ---------------------------------------------------------------- 1. prerequisites
  Step "1. Prerequisites"
  foreach ($t in @("git", "node", "npm")) {
    if (-not (Have $t)) { Fail "$t not found. Install it first (Node 22 LTS from https://nodejs.org)."; throw "missing $t" }
  }
  $nodeVer = [version](node -v).TrimStart("v")
  $nodeOk = ($nodeVer.Major -eq 22 -and $nodeVer -ge [version]"22.23.4") -or ($nodeVer.Major -eq 24 -and $nodeVer -ge [version]"24.22.1") -or ($nodeVer.Major -ge 26)
  if (-not $nodeOk) {
    Fail "Node $nodeVer is not supported by Forge CLI 16.1.0 (needs 22.23.4+ or 24.22.1+). Install the latest Node 22 LTS, open a NEW terminal, check 'node -v', then re-run."
    throw "unsupported Node version"
  }
  Ok "Node v$nodeVer"

  $py = $null
  foreach ($c in @("py", "python", "python3")) { if (Have $c) { $py = $c; break } }
  if (-not $py) { Fail "Python 3.11+ not found (https://www.python.org/downloads/)."; throw "missing python" }
  $pyVer = & $py --version 2>&1
  Ok "$pyVer (via '$py')"

  # ---------------------------------------------------------------- 2. forge cli + login
  Step "2. Forge CLI"
  if (-not (Have "forge")) {
    Write-Host "  Installing @forge/cli globally..."
    Run "install Forge CLI" { npm install -g "@forge/cli@latest" }
  } else { Ok "forge $(forge --version)" }

  # Usage analytics prompt blocks non-interactive use; answer it once (change to true if you like).
  # cmd /c keeps PowerShell 5.1 from turning native stderr output into a terminating error.
  cmd /c "forge settings set usage-analytics false >nul 2>&1"

  cmd /c "forge whoami >nul 2>&1"
  $loggedIn = ($LASTEXITCODE -eq 0)
  if (-not $loggedIn) {
    Warn "Not logged in to Forge. Starting 'forge login' (interactive: it asks for your Atlassian email and an API token)."
    Write-Host "  Create a token at https://id.atlassian.com/manage-profile/security/api-tokens and paste it only into this prompt."
    forge login
    if ($LASTEXITCODE -ne 0) { Fail "forge login"; Record "forge login" "FAIL"; throw "forge login failed" }
  }
  Ok "Forge login"; Record "forge login" "PASS"

  # ---------------------------------------------------------------- 3. dependencies + builds
  Step "3. Dependencies and builds"
  Push-Location (Join-Path $root "forge-app")
  Run "forge-app npm install" { npm install --no-audit --no-fund }
  Push-Location "static\ui"
  Run "UI npm install" { npm install --no-audit --no-fund }
  Run "UI build"       { npm run build }
  Pop-Location
  Run "forge-app build" { npm run build }
  Pop-Location

  # ---------------------------------------------------------------- 4. backend venv + tests
  Step "4. Backend (Python)"
  $backend = Join-Path $root "agent-backend"
  $venv = Join-Path $backend ".venv"
  if (-not (Test-Path $venv)) { Run "create venv" { & $py -m venv $venv } } else { Ok "venv exists" }
  $venvPy = Join-Path $venv "Scripts\python.exe"
  Run "pip install" { & $venvPy -m pip install -q -r (Join-Path $backend "requirements.txt") pytest }
  Push-Location $backend
  Run "backend pytest (expect 58 pass)" { & $venvPy -m pytest -q }
  Pop-Location

  # ---------------------------------------------------------------- 5. local manifest app id
  Step "5. Manifest app ID (LOCAL ONLY, never commit)"
  $manifest = Join-Path $root "forge-app\manifest.yml"
  $text = [System.IO.File]::ReadAllText($manifest, (New-Object System.Text.UTF8Encoding($false)))  # not Get-Content: Windows PowerShell 5.1 would read UTF-8 as ANSI and corrupt non-ASCII characters
  if ($text -match "(?m)^\s+id:\s*ari:cloud:ecosystem::app/") {
    Ok "manifest already has an app id"
  } elseif ($text -match "(?m)^\s*# id: ari:cloud:ecosystem::app/REPLACE.*$") {
    $new = [regex]::Replace($text, "(?m)^\s*# id: ari:cloud:ecosystem::app/REPLACE.*$", "  id: ari:cloud:ecosystem::app/$AppId")
    [System.IO.File]::WriteAllText($manifest, $new, (New-Object System.Text.UTF8Encoding($false)))
    Ok "app id written ($AppId)"
    Warn "manifest.yml is now modified. Do NOT commit it. Before 'git pull' run: git checkout -- forge-app/manifest.yml, then re-run this script."
  } else {
    Fail "could not find the app id placeholder in manifest.yml"; throw "manifest placeholder missing"
  }
  Record "manifest app id" "PASS"

  # ---------------------------------------------------------------- 6. node tests + lint
  Step "6. Forge tests and lint"
  Push-Location (Join-Path $root "forge-app")
  Run "forge-app tests (expect 19 pass)" { npm test }
  $env:REMOTE_BASE_URL = $Backend
  Run "forge lint (expect 0 errors, 1 app.rovo warning)" { forge lint }
  Pop-Location

  # ---------------------------------------------------------------- 7. deploy (opt-in)
  if ($Deploy) {
    Step "7. Deploy to '$Env' and upgrade installs on $Site"
    Write-Host "  Waking the backend (free Render plan can take ~50s)..."
    try { Invoke-WebRequest -Uri "$Backend/health" -UseBasicParsing -TimeoutSec 90 | Out-Null; Ok "backend awake" }
    catch { Warn "backend did not answer /health in 90s: check Render before testing" }

    Push-Location (Join-Path $root "forge-app")
    $env:REMOTE_BASE_URL = $Backend
    Run "forge deploy" { forge deploy -e $Env --approve SYSTEM_USER_CHANGE_RULE --approve MAJOR_VERSION_RULE }
    Run "forge install --upgrade Jira"       { forge install --upgrade -p Jira -s $Site -e $Env }
    Run "forge install --upgrade Confluence" { forge install --upgrade -p Confluence -s $Site -e $Env }
    Pop-Location
  } else {
    Step "7. Deploy skipped"
    Write-Host "  Re-run with -Deploy to deploy and upgrade the installs (needs access to the Forge app)."
  }
}
catch {
  Write-Host ""
  Write-Host "Setup stopped:" -ForegroundColor Red
  Write-Host ($_ | Out-String) -ForegroundColor Red
  if ($_.InvocationInfo) { Write-Host $_.InvocationInfo.PositionMessage -ForegroundColor Red }
}
finally {
  Write-Host ""
  Write-Host "=== Summary ===" -ForegroundColor Cyan
  $results | Format-Table -AutoSize
  Write-Host "Next: handover.md section 6 (verification checklist). Remember: never commit manifest.yml with the app id."
}
