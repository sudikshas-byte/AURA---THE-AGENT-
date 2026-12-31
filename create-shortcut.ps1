# Creates an AURA desktop shortcut with global hotkey Ctrl+Alt+A
$ErrorActionPreference = "Stop"
$AuraDir = $PSScriptRoot
$Launcher = Join-Path $AuraDir "launch-desktop.ps1"
$Desktop = [Environment]::GetFolderPath("Desktop")
$ShortcutPath = Join-Path $Desktop "AURA Assistant.lnk"

$WshShell = New-Object -ComObject WScript.Shell
$Shortcut = $WshShell.CreateShortcut($ShortcutPath)
$Shortcut.TargetPath = "powershell.exe"
$Shortcut.Arguments = "-ExecutionPolicy Bypass -WindowStyle Hidden -File `"$Launcher`""
$Shortcut.WorkingDirectory = $AuraDir
$Shortcut.Hotkey = "CTRL+ALT+A"
$Shortcut.Description = "Launch AURA Personal Intelligence System"
$Shortcut.Save()

Write-Host ""
Write-Host "  ✦ Created Desktop shortcut: $ShortcutPath" -ForegroundColor Cyan
Write-Host "  ✦ Press Ctrl+Alt+A anytime to summon AURA!" -ForegroundColor Green
Write-Host ""
