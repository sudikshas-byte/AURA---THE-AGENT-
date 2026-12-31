# Talk directly to AURA from Windows PowerShell (synced to your live HUD & Gemini brain!)
# Usage: .\aura.ps1 "Brief me"
#        .\aura.ps1 "Add task finish project urgent"
param(
  [Parameter(Position = 0, ValueFromRemainingArguments = $true)]
  [string[]]$Prompt
)

$Message = ($Prompt -join " ").Trim()
if (-not $Message) {
  Write-Host ""
  Write-Host "  Usage: .\aura.ps1 \"Brief me\"" -ForegroundColor Cyan
  Write-Host "         .\aura.ps1 \"Add task buy coffee\"" -ForegroundColor Cyan
  Write-Host ""
  exit 0
}

try {
  $body = @{ message = $Message } | ConvertTo-Json -Compress
  $res = Invoke-RestMethod "http://127.0.0.1:3030/api/chat" -Method Post -ContentType "application/json" -Body $body
  Write-Host ""
  Write-Host "  ✦ AURA ($($res.mode)):" -ForegroundColor Cyan
  Write-Host "  $($res.assistantMessage.content)"
  if ($res.actions -and $res.actions.Count -gt 0) {
    foreach ($a in $res.actions) {
      Write-Host "    ✓ $($a.label)" -ForegroundColor Green
    }
  }
  Write-Host ""
} catch {
  Write-Host "  AURA isn't running yet. Start it with: node server.js (or launch-desktop.ps1)" -ForegroundColor Yellow
}
