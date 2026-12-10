# Locks finished backups so the site's own account can only read them (pre-launch audit,
# 2026-12-10). Without this, if someone took over the live site, they could delete every
# backup, and Google Drive would copy the deletion.
#
# Run every hour (and at start-up) by the task "surronking-protect-backups" as SYSTEM.
# protect-backups.ps1 installs it; you don't run this file yourself.
#
# What one run does:
#   1. In BACKUP_DIR and OFFSITE_DIR (.env.live): every backup folder that hasn't changed for
#      an hour is "sealed": its owner becomes Administrators, and the site's account
#      (surronking-site) may only read it. You (the owner), Administrators and SYSTEM keep full
#      rights. Already sealed folders are skipped. Folders starting with "." (Google Drive's own)
#      are left alone.
#   2. Deletes nightly backups older than nightlyBackupDays (src/data/policies.ts, the number the
#      Privacy page states): the site's account can no longer do that itself. Only folders named
#      nightly-... whose backup.json says kind "nightly". Never anything else.
#   3. Writes the result to BACKUP_DIR\protection.json (the Health page shows it).
param(
    [string]$SiteUser = 'surronking-site',
    # The owner's account (who installed it): keeps full rights to every backup.
    [Parameter(Mandatory = $true)][string]$OwnerSid,
    [string]$BackupDir,
    [string]$OffsiteDir,
    [int]$MinAgeMinutes = 60,
    # Practice only (no administrator needed): leave each folder's owner as it is.
    [switch]$KeepOwner,
    # Load the functions only (used by protect-backups.ps1), do nothing.
    [switch]$FunctionsOnly
)
$ErrorActionPreference = 'Stop'
$project = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path

$systemSid = New-Object Security.Principal.SecurityIdentifier('S-1-5-18')
$adminsSid = New-Object Security.Principal.SecurityIdentifier('S-1-5-32-544')
$ownerId = New-Object Security.Principal.SecurityIdentifier($OwnerSid)
$siteSid = (New-Object Security.Principal.NTAccount($SiteUser)).Translate([Security.Principal.SecurityIdentifier])
# Any of these rights would let the site change or delete: write, append, extended attributes,
# delete inside, attributes, delete, change rights, take ownership.
$writeMask = 0x2 -bor 0x4 -bor 0x10 -bor 0x40 -bor 0x100 -bor 0x10000 -bor 0x40000 -bor 0x80000

function Get-LiveSetting([string]$name) {
    $line = Get-Content (Join-Path $project '.env.live') | Where-Object { $_ -match "^$name=" } | Select-Object -First 1
    if ($line) { ($line -replace "^$name=", '').Trim() }
}

function Test-SiteCanChange($acl) {
    foreach ($r in $acl.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier])) {
        if ($r.IdentityReference -eq $siteSid -and $r.AccessControlType -eq 'Allow' -and ([int]$r.FileSystemRights -band $writeMask)) { return $true }
    }
    $false
}

function Test-Sealed([string]$dir) {
    $items = @(Get-Item -LiteralPath $dir -Force) + @(Get-ChildItem -LiteralPath $dir -Recurse -Force)
    $first = $true
    foreach ($item in $items) {
        $acl = $item.GetAccessControl()
        if ($first -and -not $acl.AreAccessRulesProtected) { return $false }
        $first = $false
        if (-not $KeepOwner -and $acl.GetOwner([Security.Principal.SecurityIdentifier]) -ne $adminsSid) { return $false }
        if (Test-SiteCanChange $acl) { return $false }
    }
    $true
}

function Protect-Folder([string]$dir) {
    $item = Get-Item -LiteralPath $dir -Force
    $acl = New-Object Security.AccessControl.DirectorySecurity
    $acl.SetAccessRuleProtection($true, $false)
    foreach ($sid in @($systemSid, $adminsSid, $ownerId)) {
        $acl.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($sid, 'FullControl', 'ContainerInherit, ObjectInherit', 'None', 'Allow')))
    }
    $acl.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($siteSid, 'ReadAndExecute', 'ContainerInherit, ObjectInherit', 'None', 'Allow')))
    if (-not $KeepOwner) { $acl.SetOwner($adminsSid) }
    $item.SetAccessControl($acl)
    # Everything inside: no rules of its own (so nothing left from when the site wrote it),
    # rights from the folder above, and the same owner (an owner could give itself rights back).
    foreach ($child in Get-ChildItem -LiteralPath $dir -Recurse -Force) {
        $c = $child.GetAccessControl()
        foreach ($r in @($c.GetAccessRules($true, $false, [Security.Principal.SecurityIdentifier]))) { [void]$c.RemoveAccessRuleSpecific($r) }
        $c.SetAccessRuleProtection($false, $false)
        if (-not $KeepOwner) { $c.SetOwner($adminsSid) }
        $child.SetAccessControl($c)
    }
}

function Get-NightlyKeepDays {
    $text = Get-Content -Raw (Join-Path $project 'src\data\policies.ts')
    if ($text -match 'nightlyBackupDays:\s*(\d+)') { return [int]$Matches[1] }
    throw 'nightlyBackupDays was not found in src\data\policies.ts, so no nightly backup was deleted.'
}

function Remove-OldNightly([string]$dir, [int]$keepDays, [DateTimeOffset]$now) {
    $removed = @()
    foreach ($folder in Get-ChildItem -LiteralPath $dir -Directory -Force -Filter 'nightly-*') {
        $manifest = Join-Path $folder.FullName 'backup.json'
        if (-not (Test-Path -LiteralPath $manifest)) { continue }
        $text = Get-Content -Raw -LiteralPath $manifest
        if ($text -notmatch '"kind":\s*"nightly"' -or $text -notmatch '"copy":\s*"live"' -or $text -notmatch '"madeAt":\s*"([^"]+)"') { continue }
        $made = [DateTimeOffset]::Parse($Matches[1], [Globalization.CultureInfo]::InvariantCulture)
        if ($made -lt $now.AddDays(-$keepDays)) {
            Remove-Item -LiteralPath $folder.FullName -Recurse -Force
            $removed += $folder.Name
        }
    }
    , $removed
}

if ($FunctionsOnly) { return }

if (-not $BackupDir) { $BackupDir = Get-LiveSetting 'BACKUP_DIR' }
if (-not $OffsiteDir) { $OffsiteDir = Get-LiveSetting 'OFFSITE_DIR' }
$sealed = @(); $pruned = @(); $errors = @()
$cutoff = (Get-Date).AddMinutes(-$MinAgeMinutes)
foreach ($root in @($BackupDir, $OffsiteDir) | Where-Object { $_ -and (Test-Path -LiteralPath $_) }) {
    foreach ($dir in Get-ChildItem -LiteralPath $root -Directory -Force | Where-Object { -not $_.Name.StartsWith('.') }) {
        try {
            if (Test-Sealed $dir.FullName) { continue }
            $newest = @($dir) + @(Get-ChildItem -LiteralPath $dir.FullName -Recurse -Force) | Sort-Object LastWriteTime -Descending | Select-Object -First 1
            if ($newest.LastWriteTime -gt $cutoff) { continue } # may still be being written
            Protect-Folder $dir.FullName
            $sealed += $dir.Name
        } catch {
            $errors += "$($dir.Name): $($_.Exception.Message)"
        }
    }
}
try {
    if ($BackupDir -and (Test-Path -LiteralPath $BackupDir)) { $pruned = Remove-OldNightly $BackupDir (Get-NightlyKeepDays) ([DateTimeOffset]::UtcNow) }
} catch {
    $errors += "deleting old nightly backups: $($_.Exception.Message)"
}

if ($BackupDir -and (Test-Path -LiteralPath $BackupDir)) {
    $status = [ordered]@{
        at = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ')
        sealed = $sealed
        pruned = $pruned
        errors = $errors
    }
    # UTF-8 without a byte-order mark, so the site can read it as JSON.
    [IO.File]::WriteAllText((Join-Path $BackupDir 'protection.json'), ($status | ConvertTo-Json) + "`n", (New-Object Text.UTF8Encoding($false)))
}
Write-Output "sealed: $($sealed.Count), old nightly deleted: $($pruned.Count), problems: $($errors.Count)"
foreach ($e in $errors) { Write-Output "  $e" }
if ($errors.Count) { exit 1 }
