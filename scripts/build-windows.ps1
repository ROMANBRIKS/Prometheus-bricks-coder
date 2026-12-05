$ErrorActionPreference = 'Stop'
if ($env:OS -ne 'Windows_NT') { throw 'This script must be run on Windows.' }
if (-not (Test-Path 'node_modules')) { throw 'Dependencies are missing. Run .\scripts\setup-windows.ps1 first.' }

Write-Host 'Running automated tests and syntax checks...' -ForegroundColor Cyan
npm run test:all
if ($LASTEXITCODE -ne 0) { throw 'Automated tests or syntax checks failed; installer was not created.' }

Write-Host 'Building production application...' -ForegroundColor Cyan
npm run build
if ($LASTEXITCODE -ne 0) { throw 'Production build failed; installer was not created.' }

Write-Host 'Building Windows NSIS installer...' -ForegroundColor Cyan
npx electron-builder --win nsis
if ($LASTEXITCODE -ne 0) { throw 'Windows installer packaging failed.' }

$installer = Get-ChildItem 'release' -Filter '*-Setup.exe' -File
if (-not $installer) { throw 'Installer output was not found in .\release.' }
$installer | ForEach-Object { Get-FileHash $_.FullName -Algorithm SHA256 | Format-List }
Write-Host 'Installer build completed. Output is in .\release' -ForegroundColor Green
