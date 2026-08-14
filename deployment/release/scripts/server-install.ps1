$ErrorActionPreference = "Stop"

$deployRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$backendRoot = Join-Path $deployRoot "backend"
$frontendRoot = Join-Path $deployRoot "frontend"
$envPath = Join-Path $backendRoot ".env"
$envExamplePath = Join-Path $deployRoot "env.production.example"

if (!(Test-Path $backendRoot)) {
  throw "Backend folder not found: $backendRoot"
}

if (!(Test-Path $frontendRoot)) {
  throw "Frontend folder not found: $frontendRoot"
}

if (!(Test-Path $envPath)) {
  Copy-Item -Path $envExamplePath -Destination $envPath -Force
  Write-Host "Created backend\.env from env.production.example"
  Write-Host "Edit $envPath before running the service in production."
}

Push-Location $backendRoot
try {
  npm ci --omit=dev
  npm run db:migrate
}
finally {
  Pop-Location
}

Write-Host "Install complete."
Write-Host "Backend: $backendRoot"
Write-Host "Frontend: $frontendRoot"
Write-Host "Next: run .\scripts\server-start.ps1 or install service with .\scripts\install-nssm-service.ps1"
