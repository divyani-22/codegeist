<#
  Writes the Forge app ID into your LOCAL forge-app\manifest.yml. Safe to run twice.
  Never commit that change: in git the manifest keeps the commented placeholder.
  Usage:  scripts\set-app-id.ps1
#>
$AppId = "68065da4-dde1-4f4d-9cc4-92ed095e0988"
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$file = Join-Path $root "forge-app\manifest.yml"
$utf8 = New-Object System.Text.UTF8Encoding($false)   # read and write UTF-8 so dashes are not garbled on Windows PowerShell 5.1
$text = [System.IO.File]::ReadAllText($file, $utf8)
if ($text -match "(?m)^\s+id:\s*ari:cloud:ecosystem::app/") { Write-Host "OK: the manifest already has an app id."; exit 0 }
$pattern = "(?m)^\s*# id: ari:cloud:ecosystem::app/REPLACE.*$"
if ($text -notmatch $pattern) { Write-Host "FAIL: could not find the app id placeholder in $file" -ForegroundColor Red; exit 1 }
$new = [regex]::Replace($text, $pattern, "  id: ari:cloud:ecosystem::app/$AppId")
[System.IO.File]::WriteAllText($file, $new, $utf8)
Write-Host "OK: app id written. Do NOT commit forge-app\manifest.yml." -ForegroundColor Green
