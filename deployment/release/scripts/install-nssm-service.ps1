$ErrorActionPreference = "Stop"

param(
  [string]$ServiceName = "RelayWA-Backend",
  [string]$NodePath = "C:\Program Files\nodejs\node.exe"
)

$deployRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$backendRoot = Join-Path $deployRoot "backend"
$serverPath = Join-Path $backendRoot "dist\server.js"
$nssm = Get-Command nssm.exe -ErrorAction SilentlyContinue

if (!$nssm) {
  throw "nssm.exe was not found in PATH. Install NSSM first, then rerun this script."
}

if (!(Test-Path $NodePath)) {
  throw "Node executable not found: $NodePath"
}

if (!(Test-Path $serverPath)) {
  throw "Backend server file not found: $serverPath"
}

& $nssm.Source install $ServiceName $NodePath $serverPath
& $nssm.Source set $ServiceName AppDirectory $backendRoot
& $nssm.Source set $ServiceName AppEnvironmentExtra NODE_ENV=production
& $nssm.Source set $ServiceName Start SERVICE_AUTO_START
& $nssm.Source set $ServiceName AppStdout (Join-Path $backendRoot "relaywa-service.out.log")
& $nssm.Source set $ServiceName AppStderr (Join-Path $backendRoot "relaywa-service.err.log")
& $nssm.Source start $ServiceName

Write-Host "Installed and started service: $ServiceName"
