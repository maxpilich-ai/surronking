# Removes the "surronking-live" task (the way back from install-live-task.ps1).
# Run in PowerShell opened with "Run as administrator". Stop the live copy first
# with: npm run live -- stop
#
#   powershell -ExecutionPolicy Bypass -File C:\Projects\surronking\scripts\windows\uninstall-live-task.ps1
param([string]$TaskName = 'surronking-live')
$ErrorActionPreference = 'Stop'
if (-not (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue)) { Write-Host "There is no task '$TaskName'."; exit 0 }
Stop-ScheduledTask -TaskName $TaskName
Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
Write-Host "Removed the task '$TaskName'. The live site no longer starts by itself."
