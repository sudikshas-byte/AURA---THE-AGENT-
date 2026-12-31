# Launch AURA Personal Intelligence System
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
Write-Host ""
Write-Host "  Starting AURA at http://localhost:3030 ..." -ForegroundColor Cyan
Write-Host "  Press Ctrl+C to stop." -ForegroundColor DarkGray
Write-Host ""
Start-Process "http://localhost:3030"
node server.js
