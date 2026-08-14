$ErrorActionPreference = "Stop"

$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..")
$releaseRoot = Join-Path $repoRoot "deployment\release"
$frontendRelease = Join-Path $releaseRoot "frontend"
$backendRelease = Join-Path $releaseRoot "backend"
$scriptsRelease = Join-Path $releaseRoot "scripts"
$iisRelease = Join-Path $releaseRoot "iis"
$nginxRelease = Join-Path $releaseRoot "nginx"

Remove-Item -LiteralPath $releaseRoot -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force -Path $frontendRelease, $backendRelease, $scriptsRelease, $iisRelease, $nginxRelease | Out-Null

Push-Location (Join-Path $repoRoot "Frontend")
try {
  if (!(Test-Path "node_modules")) {
    npm ci
  }
  npm run build
  Copy-Item -Path "dist\*" -Destination $frontendRelease -Recurse -Force
}
finally {
  Pop-Location
}

Push-Location (Join-Path $repoRoot "Backend")
try {
  if (!(Test-Path "node_modules")) {
    npm ci
  }
  npm run build
  Copy-Item -Path "dist" -Destination $backendRelease -Recurse -Force
  Copy-Item -Path "package.json", "package-lock.json" -Destination $backendRelease -Force
  $packagePath = Join-Path $backendRelease "package.json"
  $packageJson = Get-Content -Path $packagePath -Raw | ConvertFrom-Json
  $packageJson.scripts.start = "node dist/server.js"
  $packageJson.scripts.'db:migrate' = "node dist/db/migrate.js"
  $packageJson.scripts.PSObject.Properties.Remove("dev")
  $packageJson.scripts.PSObject.Properties.Remove("build")
  $packageJson.scripts.PSObject.Properties.Remove("lint")
  $packageJson.devDependencies = @{}
  $packageJson | ConvertTo-Json -Depth 20 | Set-Content -Path $packagePath
}
finally {
  Pop-Location
}

Copy-Item -Path (Join-Path $repoRoot "deployment\env.production.example") -Destination (Join-Path $releaseRoot "env.production.example") -Force
Copy-Item -Path (Join-Path $repoRoot "deployment\iis\web.config") -Destination (Join-Path $frontendRelease "web.config") -Force
Copy-Item -Path (Join-Path $repoRoot "deployment\iis\web.config") -Destination (Join-Path $iisRelease "web.config") -Force
Copy-Item -Path (Join-Path $repoRoot "deployment\nginx\relaywa.conf") -Destination (Join-Path $nginxRelease "relaywa.conf") -Force
Copy-Item -Path (Join-Path $repoRoot "deployment\scripts\server-install.ps1") -Destination $scriptsRelease -Force
Copy-Item -Path (Join-Path $repoRoot "deployment\scripts\server-start.ps1") -Destination $scriptsRelease -Force
Copy-Item -Path (Join-Path $repoRoot "deployment\scripts\install-nssm-service.ps1") -Destination $scriptsRelease -Force
Copy-Item -Path (Join-Path $repoRoot "deployment\SERVER-README.md") -Destination (Join-Path $releaseRoot "README.md") -Force

Write-Host "Release created at $releaseRoot"
Write-Host "Frontend static files: $frontendRelease"
Write-Host "Backend app: $backendRelease"
