# Protects the backups from the site's own account (pre-launch audit, 2026-12-10).
#
# Why: today every account on this PC, including surronking-site (the account the live site
# runs as), can change or delete everything in the backup folder and the Google Drive copy.
# If someone ever took over the live site, they could destroy the backups too, and Google Drive
# would copy the deletion. After this, the site's account can still MAKE backups, but once a
# backup is finished (an hour after its last change) it can only READ it.
#
# Run ONCE, yourself, in PowerShell opened with "Run as administrator":
#
#   powershell -ExecutionPolicy Bypass -File C:\Projects\surronking\scripts\windows\protect-backups.ps1
#
# To undo all of it (puts the folders' rights back as they were, removes the task):
#
#   powershell -ExecutionPolicy Bypass -File C:\Projects\surronking\scripts\windows\protect-backups.ps1 -Undo
#
# What it does, in order (nothing is deleted except the test folders it makes itself):
#   1. Saves the current rights of BACKUP_DIR and OFFSITE_DIR (.env.live) to a file in YOUR user
#      folder (the site's account can't change it), for -Undo.
#   2. Sets the rights of those two folders: you, Administrators and SYSTEM: full; the site's
#      account: read, and make new folders; on a folder it made itself: change it, until sealed.
#      "Authenticated Users" (every account) no longer gets "change" there.
#   3. Installs the task "surronking-protect-backups": runs seal-backups.ps1 as SYSTEM every
#      hour and at start-up. It seals finished backups (read-only for the site's account) and
#      deletes nightly backups older than 14 days, which the site's account can no longer do.
#   4. Runs it once now and shows the result.
#   5. Checks from the site's side: a short one-off task runs backup-access-test.ps1 as
#      surronking-site (no password needed: Windows' "do not store password" mode, local files
#      only), on a throwaway sealed "canary" folder. It must be able to make, change and delete
#      its own new folder, and must NOT be able to change, rename, delete, re-permission or take
#      over the sealed one. Then the canary folders are deleted.
#   If any check fails, or the check can't run, it undoes steps 2 to 4 by itself and says so.
# The live site keeps running the whole time; nothing here stops or restarts it.
param([string]$SiteUser = 'surronking-site', [string]$TaskName = 'surronking-protect-backups', [switch]$Undo)
$ErrorActionPreference = 'Stop'

$me = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
if (-not $me.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    Write-Host 'This window is not an administrator window.'
    Write-Host 'Open the Start menu, type PowerShell, right-click it, choose "Run as administrator", and run this again.'
    exit 1
}
$project = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$ownerSid = [Security.Principal.WindowsIdentity]::GetCurrent().User
. (Join-Path $PSScriptRoot 'seal-backups.ps1') -OwnerSid $ownerSid.Value -SiteUser $SiteUser -FunctionsOnly
$backupDir = Get-LiveSetting 'BACKUP_DIR'
$offsiteDir = Get-LiveSetting 'OFFSITE_DIR'
$dataDir = Get-LiveSetting 'DATA_DIR'
$roots = @($backupDir, $offsiteDir) | Where-Object { $_ }
foreach ($r in $roots) { if (-not (Test-Path -LiteralPath $r)) { throw "$r (from .env.live) does not exist. Nothing was changed." } }
$saved = Join-Path $env:USERPROFILE 'surronking-backup-rights-before.txt'
$canaryName = 'zz-protect-canary'
function Step($n, $text) { Write-Host ''; Write-Host "Step $n. $text" -ForegroundColor Cyan }

function Undo-Protection {
    Write-Host ''
    Write-Host 'Undoing: putting the rights back as they were.' -ForegroundColor Yellow
    if (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue) { Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false }
    if (-not (Test-Path -LiteralPath $saved)) { Write-Host "  No saved rights in $saved, so the folders' rights were left as they are."; return }
    foreach ($line in Get-Content -LiteralPath $saved) {
        $path, $sddl = $line -split '\|', 2
        if (-not (Test-Path -LiteralPath $path)) { continue }
        $acl = (Get-Item -LiteralPath $path).GetAccessControl('Access')
        $acl.SetSecurityDescriptorSddlForm($sddl, 'Access')
        (Get-Item -LiteralPath $path).SetAccessControl($acl)
        # Sealed folders inside: back to the rights of the folder above, owned by you.
        foreach ($item in Get-ChildItem -LiteralPath $path -Recurse -Force) {
            $c = $item.GetAccessControl()
            foreach ($r in @($c.GetAccessRules($true, $false, [Security.Principal.SecurityIdentifier]))) { [void]$c.RemoveAccessRuleSpecific($r) }
            $c.SetAccessRuleProtection($false, $false)
            $c.SetOwner($ownerSid)
            $item.SetAccessControl($c)
        }
        Write-Host "  $path : rights put back."
    }
    $status = Join-Path $backupDir 'protection.json'
    if (Test-Path -LiteralPath $status) { Remove-Item -LiteralPath $status -Force }
    Write-Host '  Done. The task is removed. (The saved file stays, in case you protect them again.)'
}

if ($Undo) { Undo-Protection; exit 0 }

# ---- 1. Save the current rights ----
Step 1 "Save the current rights of the backup folders to $saved"
if (Test-Path -LiteralPath $saved) {
    Write-Host '  Already saved by an earlier run: kept as it is (it holds the rights from before any change).'
} else {
    $roots | ForEach-Object { "$_|$((Get-Item -LiteralPath $_).GetAccessControl('Access').GetSecurityDescriptorSddlForm('Access'))" } | Set-Content -LiteralPath $saved -Encoding UTF8
    Write-Host '  Saved.'
}

try {
    # ---- 2. Rights of the two folders ----
    Step 2 'Set the rights of the backup folders'
    $creatorOwner = New-Object Security.Principal.SecurityIdentifier('S-1-3-0')
    foreach ($root in $roots) {
        $acl = New-Object Security.AccessControl.DirectorySecurity
        $acl.SetAccessRuleProtection($true, $false)
        foreach ($sid in @($systemSid, $adminsSid, $ownerId)) {
            $acl.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($sid, 'FullControl', 'ContainerInherit, ObjectInherit', 'None', 'Allow')))
        }
        # The site's account: on this folder, read and make new folders (no delete inside) ...
        $acl.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($siteSid, 'ReadAndExecute, CreateDirectories', 'None', 'None', 'Allow')))
        # ... read everything below ...
        $acl.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($siteSid, 'ReadAndExecute', 'ContainerInherit, ObjectInherit', 'InheritOnly', 'Allow')))
        # ... and change what it made itself, until seal-backups.ps1 seals it.
        $acl.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($creatorOwner, 'Modify', 'ContainerInherit, ObjectInherit', 'InheritOnly', 'Allow')))
        (Get-Item -LiteralPath $root).SetAccessControl($acl)
        Write-Host "  $root : done."
    }

    # ---- 3. The hourly task ----
    Step 3 "Install the task $TaskName (as SYSTEM, every hour and at start-up)"
    $sealArgs = "-NoProfile -ExecutionPolicy Bypass -File `"$(Join-Path $PSScriptRoot 'seal-backups.ps1')`" -OwnerSid $($ownerSid.Value) -SiteUser $SiteUser"
    $action = New-ScheduledTaskAction -Execute (Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe') -Argument $sealArgs -WorkingDirectory $project
    $triggers = @(
        (New-ScheduledTaskTrigger -Once -At (Get-Date).Date -RepetitionInterval (New-TimeSpan -Hours 1)),
        (New-ScheduledTaskTrigger -AtStartup)
    )
    $principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
    $settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit (New-TimeSpan -Minutes 30) -MultipleInstances IgnoreNew -StartWhenAvailable
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $triggers -Principal $principal -Settings $settings `
        -Description 'surronking.com: seals finished backups (read-only for the site account) and deletes nightly backups older than 14 days.' -Force | Out-Null
    Write-Host '  Installed.'

    # ---- 4. Run it once now ----
    Step 4 'Run it once now'
    Start-ScheduledTask -TaskName $TaskName
    $deadline = (Get-Date).AddMinutes(5)
    do { Start-Sleep -Seconds 2 } while ((Get-ScheduledTask -TaskName $TaskName).State -eq 'Running' -and (Get-Date) -lt $deadline)
    $result = (Get-ScheduledTaskInfo -TaskName $TaskName).LastTaskResult
    Write-Host "  Finished (result $result). $(Get-Content -Raw -LiteralPath (Join-Path $backupDir 'protection.json'))"
    if ($result -ne 0) { throw "The first run reported a problem (result $result): see protection.json above." }

    # ---- 5. Check from the site's side ----
    Step 5 "Check from the site's side (a one-off task as $SiteUser)"
    foreach ($root in $roots) {
        $canary = Join-Path $root $canaryName
        if (Test-Path -LiteralPath $canary) { Remove-Item -LiteralPath $canary -Recurse -Force }
        New-Item -ItemType Directory -Path $canary | Out-Null
        Set-Content -LiteralPath (Join-Path $canary 'canary.txt') 'A throwaway test folder. Safe to delete.'
        Protect-Folder $canary
    }
    $out = Join-Path $dataDir 'service\backup-access-test.txt'
    if (Test-Path -LiteralPath $out) { Remove-Item -LiteralPath $out -Force }
    $testName = 'surronking-backup-access-test'
    $testArgs = "-NoProfile -ExecutionPolicy Bypass -File `"$(Join-Path $PSScriptRoot 'backup-access-test.ps1')`" -Roots `"$($roots -join '|')`" -CanaryName $canaryName -Out `"$out`""
    $testAction = New-ScheduledTaskAction -Execute (Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe') -Argument $testArgs -WorkingDirectory $project
    $testPrincipal = New-ScheduledTaskPrincipal -UserId "$env:COMPUTERNAME\$SiteUser" -LogonType S4U -RunLevel Limited
    Register-ScheduledTask -TaskName $testName -Action $testAction -Principal $testPrincipal -Force | Out-Null
    try {
        Start-ScheduledTask -TaskName $testName
        $deadline = (Get-Date).AddMinutes(2)
        do { Start-Sleep -Seconds 2 } while (-not (Test-Path -LiteralPath $out) -and (Get-Date) -lt $deadline)
        Start-Sleep -Seconds 1
    } finally {
        Unregister-ScheduledTask -TaskName $testName -Confirm:$false
        # Remove the test folders, also any a failed check left behind.
        foreach ($root in $roots) {
            Get-ChildItem -LiteralPath $root -Directory -Force | Where-Object { $_.Name -like "$canaryName*" -or $_.Name -like 'zz-access-test-*' } |
                ForEach-Object { Remove-Item -LiteralPath $_.FullName -Recurse -Force }
        }
    }
    if (-not (Test-Path -LiteralPath $out)) { throw "The check as $SiteUser did not run (no result within 2 minutes)." }
    $lines = Get-Content -LiteralPath $out
    Remove-Item -LiteralPath $out -Force
    $lines | ForEach-Object { Write-Host "  $_" }
    if (-not ($lines | Where-Object { $_ -like "ran as *\$SiteUser" })) { throw "The check did not run as $SiteUser." }
    if ($lines | Where-Object { $_ -like 'FAIL*' }) { throw 'At least one check failed (see FAIL above).' }
} catch {
    Write-Host ''
    Write-Host "  Stopped: $($_.Exception.Message)" -ForegroundColor Red
    Undo-Protection
    Write-Host ''
    Write-Host 'Nothing is protected yet, and everything works as before. Copy this window to Claude.' -ForegroundColor Yellow
    exit 1
}

Write-Host ''
Write-Host 'All done. The backups are protected from the site''s account.' -ForegroundColor Green
Write-Host 'The Health page shows "Backup protection". To undo: run this again with -Undo.'
