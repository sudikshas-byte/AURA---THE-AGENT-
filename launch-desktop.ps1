# Launch AURA in a sleek frameless desktop app window (starts server if needed)
$ErrorActionPreference = "Stop"
$AuraDir = $PSScriptRoot
$Url = "http://localhost:3030"

# Check if server is already listening on 3030
$running = $false
try {
  $null = Invoke-RestMethod "$Url/api/health" -TimeoutSec 2
  $running = $true
} catch {
  $running = $false
}

if (-not $running) {
  Start-Process -FilePath "node" -ArgumentList "server.js" -WorkingDirectory $AuraDir -WindowStyle Hidden
  for ($i = 0; $i -lt 15; $i++) {
    Start-Sleep -Milliseconds 300
    try {
      $null = Invoke-RestMethod "$Url/api/health" -TimeoutSec 1
      break
    } catch {}
  }
}

# Prefer Edge or Chrome --app mode for a native Muse / JARVIS window
$browsers = @(
  "$env:ProgramFiles(x86)\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
  "$env:LocalAppData\Google\Chrome\Application\chrome.exe"
)

$exe = $browsers | Where-Object { Test-Path $_ } | Select-Object -First 1
if ($exe) {
  Start-Process -FilePath $exe -ArgumentList "--app=$Url", "--window-size=1180,760"
} else {
  Start-Process $Url
}
