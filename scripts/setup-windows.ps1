$ErrorActionPreference = 'Stop'
Write-Host 'Prometheus Bricks Coder - Windows setup' -ForegroundColor Cyan
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Node.js 22 LTS or newer is required. Install it from https://nodejs.org/ and rerun this script.' }
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) { throw 'npm was not found. Reinstall Node.js with npm included.' }
$nodeVersion = (node --version).TrimStart('v')
node --version
$parts = $nodeVersion.Split('.') | ForEach-Object { [int]$_ }
if (($parts[0] -lt 22) -or (($parts[0] -eq 22) -and ($parts[1] -lt 23)) -or (($parts[0] -eq 22) -and ($parts[1] -eq 23) -and ($parts[2] -lt 4))) { Write-Warning 'REA and BLA CLI actions require system Node.js 22.23.4 or newer. The desktop app can still install, but those integrations will be blocked until Node is upgraded.' }
npm --version
npm install --no-audit --no-fund --fetch-retries=5 --fetch-timeout=120000
Write-Host 'Dependencies installed. Run .\scripts\build-windows.ps1 to build the installer.' -ForegroundColor Green
