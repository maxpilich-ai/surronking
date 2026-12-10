<#
  surronking.com: set up the backup vault (second pre-launch audit, 2026-12-10).

  Run ONCE, by the owner, in a PowerShell window opened with "Run as administrator":
      cd C:\Projects\surronking
      powershell -ExecutionPolicy Bypass -File scripts\windows\install-backup-vault.ps1
  To stop it later (the vault and its copies are kept; delete them by hand if ever wanted):
      powershell -ExecutionPolicy Bypass -File scripts\windows\install-backup-vault.ps1 -Undo

  What it does:
    1. Makes the vault folder (default C:\SiteVault). It is created already locked: only SYSTEM and
       administrators can change it, you can read it, and the site's account (surronking-site)
       can't open it at all, so it can't read, change or delete anything in it. Only the vault's "status" folder is readable
       by the site's account, so its Health page can show that copies are being made.
    2. Puts a copy of backup-vault.ps1 inside the vault, so no other account can change the
       script that runs with full rights.
    3. Makes the Windows task "surronking-backup-vault": every hour and at startup, as SYSTEM, it
       copies finished live backups from BACKUP_DIR into the vault and removes nightly copies
       there after 14 days. Pre-deploy copies stay. It never changes or deletes anything in
       BACKUP_DIR (backup-vault.ps1 says why).
    4. Runs the task once and shows the result.
  It changes nothing else: BACKUP_DIR, the site, its account and the other tasks stay as they are.
#>
param(
  [string]$Vault = 'C:\SiteVault',
  [string]$SiteUser = 'surronking-site',
  [string]$Source = '',
  [int]$KeepNightlyDays = 14,
  [switch]$Undo
)
$ErrorActionPreference = 'Stop'
$taskName = 'surronking-backup-vault'
$marker = 'vault.txt'

$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  throw 'Please run this in a PowerShell window opened with "Run as administrator".'
}

if ($Undo) {
  if (Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue) {
    Unregister-ScheduledTask -TaskName $taskName -Confirm:$false
    Write-Host "Removed the task $taskName. The vault $Vault and its copies are kept."
  } else {
    Write-Host "There is no task $taskName. Nothing changed."
  }
  return
}

$projectRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
if (-not $Source) {
  $envFile = Join-Path $projectRoot '.env.live'
  $line = Get-Content -LiteralPath $envFile | Where-Object { $_ -match '^\s*BACKUP_DIR\s*=' } | Select-Object -First 1
  if (-not $line) { throw "BACKUP_DIR is not set in $envFile." }
  $Source = ($line -replace '^\s*BACKUP_DIR\s*=\s*', '').Trim().Trim('"')
}
if (-not (Test-Path -LiteralPath $Source -PathType Container)) { throw "The backup folder $Source does not exist." }
$reparse = [IO.FileAttributes]::ReparsePoint
if (((Get-Item -LiteralPath $Source -Force).Attributes -band $reparse) -ne 0) { throw "The backup folder $Source is a link. Stopped." }
$Source = [IO.Path]::GetFullPath($Source).TrimEnd('\')
$Vault = [IO.Path]::GetFullPath($Vault).TrimEnd('\')
# Directly on a drive (like C:\SiteVault): a folder above it that another account owns could be
# swapped for a link (review, 2026-12-10).
if ([IO.Path]::GetDirectoryName($Vault) -ne [IO.Path]::GetPathRoot($Vault)) {
  throw "The vault must sit directly on a drive, like C:\SiteVault (got $Vault)."
}

$systemSid = New-Object Security.Principal.SecurityIdentifier('S-1-5-18')
$adminsSid = New-Object Security.Principal.SecurityIdentifier('S-1-5-32-544')
$ownerSid = [Security.Principal.WindowsIdentity]::GetCurrent().User
$siteSid = (New-Object Security.Principal.NTAccount($SiteUser)).Translate([Security.Principal.SecurityIdentifier])

function New-LockedSecurity {
  $s = New-Object Security.AccessControl.DirectorySecurity
  $s.SetAccessRuleProtection($true, $false) # nothing inherited from above
  $s.SetOwner($adminsSid)
  foreach ($sid in @($systemSid, $adminsSid)) {
    $s.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($sid, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')))
  }
  # The owner can read and copy out, but changing anything needs "Run as administrator": a program
  # the owner runs normally can't edit the script SYSTEM runs or delete copies (review, 2026-12-10).
  $s.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($ownerSid, 'ReadAndExecute', 'ContainerInherit,ObjectInherit', 'None', 'Allow')))
  return $s
}

# The vault is a real folder (not a link), owned by Administrators, inheriting nothing, and
# only SYSTEM, Administrators and the owner have any rights on it.
function Assert-Locked {
  $item = Get-Item -LiteralPath $Vault -Force
  if (($item.Attributes -band $reparse) -ne 0) { throw "$Vault is a link. Stopped; delete it by hand." }
  $acl = Get-Acl -LiteralPath $Vault
  if ($acl.GetOwner([Security.Principal.SecurityIdentifier]) -ne $adminsSid) { throw "$Vault is not owned by Administrators. Stopped; look at it." }
  if (-not $acl.AreAccessRulesProtected) { throw "$Vault inherits rights from above. Stopped." }
  foreach ($rule in $acl.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier])) {
    if (@($systemSid, $adminsSid, $ownerSid) -notcontains $rule.IdentityReference) { throw "$Vault gives rights to $($rule.IdentityReference). Stopped." }
    $writeRights = [Security.AccessControl.FileSystemRights]'Write, Delete, DeleteSubdirectoriesAndFiles, ChangePermissions, TakeOwnership'
    if ($rule.IdentityReference -eq $ownerSid -and $rule.AccessControlType -eq 'Allow' -and ($rule.FileSystemRights -band $writeRights) -ne 0) {
      throw "$Vault lets your own account change it; it should only read. Stopped."
    }
  }
}

# ---- 1. The vault, created already locked --------------------------------------------------
if (Get-Item -LiteralPath $Vault -Force -ErrorAction SilentlyContinue) {
  $item = Get-Item -LiteralPath $Vault -Force
  if (($item.Attributes -band $reparse) -ne 0) { throw "$Vault is a link. Delete it by hand (it may have been planted), then run this again." }
  $owner = (Get-Acl -LiteralPath $Vault).GetOwner([Security.Principal.SecurityIdentifier])
  if (-not (Test-Path -LiteralPath (Join-Path $Vault $marker)) -or ($owner -ne $adminsSid -and $owner -ne $systemSid)) {
    throw "$Vault already exists but was not made by this script. Look at it, delete or rename it, then run this again."
  }
  Write-Host "The vault $Vault already exists (made by this script); its rights are set again."
  Set-Acl -LiteralPath $Vault -AclObject (New-LockedSecurity)
  Assert-Locked
} else {
  [IO.Directory]::CreateDirectory($Vault, (New-LockedSecurity)) | Out-Null
  # CreateDirectory quietly returns a folder someone else made in the same instant: check it.
  Assert-Locked
  if (@(Get-ChildItem -LiteralPath $Vault -Force).Count -ne 0) { throw "Something appeared in $Vault while it was made. Stopped; look at it." }
  Set-Content -LiteralPath (Join-Path $Vault $marker) -Encoding ASCII -Value @(
    'surronking.com backup vault. Copies of finished live backups, made every hour by the task',
    "$taskName (scripts\windows\backup-vault.ps1). Only SYSTEM and administrators can change it; the owner can read it.",
    'To put a copy back: copy its folder into BACKUP_DIR, then npm run restore -- <folder> --live.')
  Write-Host "Made the vault $Vault (only SYSTEM and administrators can change it; you can read it)."
}

foreach ($sub in @('backups', 'status', 'tools')) {
  $p = Join-Path $Vault $sub
  if (-not (Test-Path -LiteralPath $p)) { New-Item -ItemType Directory -Path $p | Out-Null }
  if (((Get-Item -LiteralPath $p -Force).Attributes -band $reparse) -ne 0) { throw "$p is a link. Stopped." }
}
# The status folder: the site's account may read it (the Health page), nothing more.
$statusDir = Join-Path $Vault 'status'
$statusAcl = Get-Acl -LiteralPath $statusDir
$statusAcl.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($siteSid, 'ReadAndExecute', 'ContainerInherit,ObjectInherit', 'None', 'Allow')))
Set-Acl -LiteralPath $statusDir -AclObject $statusAcl

# ---- 2. The script, inside the vault -------------------------------------------------------
$runScript = Join-Path $Vault 'tools\backup-vault.ps1'
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'backup-vault.ps1') -Destination $runScript -Force
Write-Host "Copied backup-vault.ps1 into $Vault\tools (run from there)."

# ---- 3. The task -------------------------------------------------------------------------
$arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$runScript`" -Source `"$Source`" -Vault `"$Vault`" -KeepNightlyDays $KeepNightlyDays"
$powershell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$action = New-ScheduledTaskAction -Execute $powershell -Argument $arguments
$hourly = New-ScheduledTaskTrigger -Once -At (Get-Date).Date.AddMinutes(30) -RepetitionInterval (New-TimeSpan -Hours 1)
$atStart = New-ScheduledTaskTrigger -AtStartup
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit (New-TimeSpan -Hours 1) -MultipleInstances IgnoreNew -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
$taskPrincipal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger @($hourly, $atStart) -Settings $settings -Principal $taskPrincipal -Force | Out-Null
Write-Host "Made the task $taskName (every hour and at startup, as SYSTEM)."

# ---- 4. Run it once ----------------------------------------------------------------------
Start-ScheduledTask -TaskName $taskName
$deadline = (Get-Date).AddMinutes(10)
do { Start-Sleep -Seconds 2 } while ((Get-ScheduledTask -TaskName $taskName).State -eq 'Running' -and (Get-Date) -lt $deadline)
$info = Get-ScheduledTaskInfo -TaskName $taskName
$statusFile = Join-Path $statusDir 'vault-status.json'
if (Test-Path -LiteralPath $statusFile) {
  $s = Get-Content -LiteralPath $statusFile -Raw | ConvertFrom-Json
  Write-Host ''
  Write-Host "First run: $($s.copies) copies in the vault; copied now: $(@($s.copied).Count); problems: $(@($s.errors).Count)."
  foreach ($e in @($s.errors)) { Write-Host "  problem: $e" }
}
if ($info.LastTaskResult -ne 0) {
  Write-Host "The task's first run reported code $($info.LastTaskResult). Show this window to Claude."
} else {
  Write-Host 'Done. The site Health page shows the vault once VAULT_DIR is set in .env.live.'
}
