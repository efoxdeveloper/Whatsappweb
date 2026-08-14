$ErrorActionPreference = "Stop"

$deployRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$backendRoot = Join-Path $deployRoot "backend"

Push-Location $backendRoot
try {
  npm start
}
finally {
  Pop-Location
}
