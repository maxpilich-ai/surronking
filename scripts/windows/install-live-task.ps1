# Installs the "surronking-live" task in Windows Task Scheduler (Module 13).
#
# The task starts scripts\live-service.mjs when the PC starts, before anyone logs in,
# and starts it again if it stops. It runs as YOUR normal user with normal rights
# ("LeastPrivilege"), never as administrator.
#
# Run this ONCE, yourself, in PowerShell opened with "Run as administrator":
# Windows only lets administrators create a task that starts with the PC.
#
#   powershell -ExecutionPolicy Bypass -File C:\Projects\surronking\scripts\windows\install-live-task.ps1
#
# It asks for your Windows password. Task Scheduler needs it to start the site
# while nobody is logged in (the option without a password has no network access,
# and the site needs the network for Stripe and email). The password goes straight
# to Task Scheduler: it is not shown, not saved in any file, not sent anywhere else.
# If you change your Windows password later, run this again.
#
# -User and -Password: install for another account (scripts\windows\setup-site-user.ps1
# uses them for the site's own account "surronking-site"; then this does not ask).
param(
    [string]$TaskName = 'surronking-live',
    [string]$User = '',
    [Security.SecureString]$Password = $null
)
$ErrorActionPreference = 'Stop'

$me = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
if (-not $me.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    Write-Host 'This window is not an administrator window.'
    Write-Host 'Open the Start menu, type PowerShell, right-click it, choose "Run as administrator", and run this again.'
    exit 1
}

$project = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$node = (Get-Command node -ErrorAction Stop).Source
$user = if ($User) { $User } else { "$env:USERDOMAIN\$env:USERNAME" }
if (-not (Test-Path (Join-Path $project '.env.live'))) { Write-Host "No .env.live in $project"; exit 1 }

$xml = @"
<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.4" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo>
    <Description>Keeps the surronking.com live copy running (scripts\live-service.mjs). Runs as $user with normal rights, not as administrator. Installed by scripts\windows\install-live-task.ps1.</Description>
  </RegistrationInfo>
  <Triggers>
    <BootTrigger>
      <Enabled>true</Enabled>
      <Delay>PT30S</Delay>
    </BootTrigger>
  </Triggers>
  <Principals>
    <Principal id="Author">
      <UserId>$user</UserId>
      <LogonType>Password</LogonType>
      <RunLevel>LeastPrivilege</RunLevel>
    </Principal>
  </Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <AllowHardTerminate>true</AllowHardTerminate>
    <StartWhenAvailable>true</StartWhenAvailable>
    <RunOnlyIfNetworkAvailable>false</RunOnlyIfNetworkAvailable>
    <IdleSettings>
      <StopOnIdleEnd>false</StopOnIdleEnd>
      <RestartOnIdle>false</RestartOnIdle>
    </IdleSettings>
    <AllowStartOnDemand>true</AllowStartOnDemand>
    <Enabled>true</Enabled>
    <Hidden>false</Hidden>
    <RunOnlyIfIdle>false</RunOnlyIfIdle>
    <WakeToRun>false</WakeToRun>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
    <Priority>5</Priority>
    <RestartOnFailure>
      <Interval>PT1M</Interval>
      <Count>999</Count>
    </RestartOnFailure>
  </Settings>
  <Actions Context="Author">
    <Exec>
      <Command>"$node"</Command>
      <Arguments>scripts\live-service.mjs</Arguments>
      <WorkingDirectory>$project</WorkingDirectory>
    </Exec>
  </Actions>
</Task>
"@

Write-Host ''
Write-Host "Installing the task '$TaskName' to run as $user (normal rights)."
if ($Password) {
    $secure = $Password.Copy()
} else {
    Write-Host "Type the Windows password for $user and press Enter. Nothing shows while you type."
    $secure = Read-Host -AsSecureString "Windows password for $user"
}
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
    $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
    Register-ScheduledTask -TaskName $TaskName -Xml $xml -User $user -Password $plain -Force | Out-Null
} catch {
    Write-Host ''
    Write-Host "The task was NOT installed: $($_.Exception.Message)"
    Write-Host 'If it says the user name or password is incorrect, run this again and retype the password.'
    exit 1
} finally {
    $plain = $null
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    $secure.Dispose()
}

$task = Get-ScheduledTask -TaskName $TaskName
Write-Host ''
Write-Host "Installed: '$TaskName' starts the live site 30 seconds after the PC starts."
Write-Host "  Runs as:     $($task.Principal.UserId) ($($task.Principal.LogonType), $($task.Principal.RunLevel))"
Write-Host "  Program:     $node scripts\live-service.mjs"
Write-Host "  Folder:      $project"
if (-not $Password) { Write-Host 'It has NOT been started now. Tell Claude it is installed; Claude switches the live copy over.' }
