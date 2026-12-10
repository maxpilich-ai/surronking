<#
  surronking.com: copy finished live backups into the vault (second pre-launch audit, 2026-12-10;
  hardened after its review, notes/2026-12-10-backup-vault/review.md).

  Runs every hour as SYSTEM (task "surronking-backup-vault", made by install-backup-vault.ps1),
  from the copy of this script inside the vault, which only SYSTEM and administrators can change.

  The site's own account can write BACKUP_DIR, so everything found there is treated as hostile:
    - BACKUP_DIR is only READ. Nothing there is changed, deleted or created.
    - Links (junctions) are skipped, and every file is opened first and then checked: the path
      Windows reports for the open file must be exactly <Source>\<folder>\<file>. A folder swapped
      for a link between the check and the copy is caught this way.
    - Only folders that look exactly like a finished live backup are copied: named nightly-... or
      pre-deploy-..., holding only surronking.db and backup.json, copy "live", the time in the name
      matching madeAt, made between an hour ago and the past (never in the future).
    - Only the file's main data is copied, through a byte limit (-MaxBackupMB); hidden extra
      streams are not copied. Before copying there must be -MinFreeGB left on the vault's drive.
      At most -MaxCopiesPerRun copies an hour, and the vault stops taking copies at -MaxVaultGB.
      Each limit reached is reported as a problem, so the Health page shows it.
    - Each copy is named <folder>-<first 12 characters of the database's SHA-256>. A fake folder
      made earlier under a real backup's name can't keep the real one out of the vault.
    - The status file never contains names found inside source folders.
  Deleting happens only in the vault: nightly copies older than -KeepNightlyDays. Pre-deploy copies
  are kept forever (owner, 2026-12-10).
#>
param(
  [Parameter(Mandatory = $true)][string]$Source,
  [Parameter(Mandatory = $true)][string]$Vault,
  [int]$KeepNightlyDays = 14,
  [int]$MinAgeMinutes = 60,
  [int]$MaxBackupMB = 2048,
  [int]$MaxCopiesPerRun = 5,
  [int]$MaxVaultGB = 20,
  [int]$MinFreeGB = 10,
  [switch]$Check
)
$ErrorActionPreference = 'Stop'
$Source = [IO.Path]::GetFullPath($Source).TrimEnd('\')
$Vault = [IO.Path]::GetFullPath($Vault).TrimEnd('\')
$inv = [Globalization.CultureInfo]::InvariantCulture
$reparse = [IO.FileAttributes]::ReparsePoint
$namePattern = '^(nightly|pre-deploy)-([0-9]{4}-[0-9]{2}-[0-9]{2}-[0-9]{4})(-[a-z0-9-]+)?$'
$allowedFiles = @('surronking.db', 'backup.json')
$maxManifestBytes = 64KB
$central = [TimeZoneInfo]::FindSystemTimeZoneById('Central Standard Time') # backup names use US Central time
$now = [DateTime]::UtcNow
$copied = New-Object System.Collections.Generic.List[string]
$pruned = New-Object System.Collections.Generic.List[string]
$skipped = New-Object System.Collections.Generic.List[string]
$errors = New-Object System.Collections.Generic.List[string]

if (-not ('SurronkingVault' -as [type])) {
  Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32.SafeHandles;
public static class SurronkingVault {
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern uint GetFinalPathNameByHandleW(SafeFileHandle file, StringBuilder path, uint size, uint flags);
  // The path Windows reports for an open file, with links resolved ("\\?\C:\...").
  public static string FinalPath(SafeFileHandle file) {
    var path = new StringBuilder(1024);
    uint n = GetFinalPathNameByHandleW(file, path, (uint)path.Capacity, 0);
    if (n == 0 || n >= path.Capacity) throw new Win32Exception(Marshal.GetLastWin32Error());
    return path.ToString();
  }
}
'@
}

function Format-Time([DateTime]$t) { return $t.ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ', $inv) }

function Test-Link([string]$Path) {
  # True when the path, or any folder above it, is a link (junction or symbolic link).
  $p = $Path
  while ($p) {
    if (Test-Path -LiteralPath $p) {
      if (((Get-Item -LiteralPath $p -Force).Attributes -band $reparse) -ne 0) { return $true }
    }
    $parent = [IO.Path]::GetDirectoryName($p)
    if (-not $parent -or $parent -eq $p) { break }
    $p = $parent
  }
  return $false
}

# Opens a source file for reading and proves it is really <Source>\<folder>\<file>.
function Open-Checked([string]$Folder, [string]$File) {
  $expected = Join-Path (Join-Path $Source $Folder) $File
  $stream = New-Object IO.FileStream($expected, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::Read)
  $final = [SurronkingVault]::FinalPath($stream.SafeFileHandle)
  if (-not [string]::Equals($final, "\\?\$expected", [StringComparison]::OrdinalIgnoreCase)) {
    $stream.Dispose()
    throw 'a file is not where it should be (a link?)'
  }
  return $stream
}

function Read-Manifest($Stream) {
  if ($Stream.Length -gt $maxManifestBytes) { throw 'backup.json is too large' }
  $reader = New-Object IO.StreamReader($Stream, [Text.Encoding]::UTF8)
  try { return $reader.ReadToEnd() | ConvertFrom-Json } catch { throw 'backup.json is not readable' }
}

function Get-MadeAt($Manifest) {
  if ($Manifest.madeAt -is [DateTime]) { return $Manifest.madeAt.ToUniversalTime() }
  return [DateTime]::Parse([string]$Manifest.madeAt, $inv, [Globalization.DateTimeStyles]::AdjustToUniversal -bor [Globalization.DateTimeStyles]::AssumeUniversal)
}

function Get-VaultBytes {
  $sum = (Get-ChildItem -LiteralPath $vaultBackups -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum
  if ($sum) { return [int64]$sum } else { return [int64]0 }
}

# Copies the main data of an open stream into a new file, never more than $Limit bytes.
# Returns the SHA-256 of what was copied.
function Copy-Capped($From, [string]$To, [int64]$Limit) {
  $sha = [Security.Cryptography.SHA256]::Create()
  $out = New-Object IO.FileStream($To, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
  try {
    $buffer = New-Object byte[] (1MB)
    $total = [int64]0
    while (($n = $From.Read($buffer, 0, $buffer.Length)) -gt 0) {
      $total += $n
      if ($total -gt $Limit) { throw "larger than $MaxBackupMB MB" }
      $out.Write($buffer, 0, $n)
      [void]$sha.TransformBlock($buffer, 0, $n, $null, 0)
    }
    [void]$sha.TransformFinalBlock((New-Object byte[] 0), 0, 0)
    return ([BitConverter]::ToString($sha.Hash) -replace '-', '').ToLowerInvariant()
  } finally {
    $out.Dispose()
    $sha.Dispose()
  }
}

# ---- Safety checks before anything is done -----------------------------------------------
if (-not (Test-Path -LiteralPath $Vault -PathType Container)) { throw "The vault $Vault does not exist. Run install-backup-vault.ps1." }
if (Test-Link $Vault) { throw "The vault $Vault is, or is inside, a link. Nothing done." }
$vaultBackups = Join-Path $Vault 'backups'
$statusDir = Join-Path $Vault 'status'
foreach ($d in @($vaultBackups, $statusDir)) {
  if (-not (Test-Path -LiteralPath $d)) { if (-not $Check) { New-Item -ItemType Directory -Path $d | Out-Null } }
  elseif (Test-Link $d) { throw "$d is a link. Nothing done." }
}
$drive = New-Object IO.DriveInfo([IO.Path]::GetPathRoot($Vault))

# What is already in the vault: "<source name>|<db sha prefix>" for each copy.
$have = @{}
foreach ($v in @(Get-ChildItem -LiteralPath $vaultBackups -Directory -Force -ErrorAction SilentlyContinue)) {
  if ($v.Name -match '^(.+)-([0-9a-f]{12})$') { $have["$($Matches[1])|$($Matches[2])"] = $true }
}

# ---- Copy new finished backups -----------------------------------------------------------
$copiesThisRun = 0
if (-not (Test-Path -LiteralPath $Source -PathType Container) -or (Test-Link $Source)) {
  $errors.Add('the backup folder is missing or is a link')
} else {
  foreach ($folder in @(Get-ChildItem -LiteralPath $Source -Directory -Force)) {
    $name = $folder.Name
    if ($name -notmatch $namePattern) { continue } # stage-..., replaced-... and anything else
    $kindFromName = $Matches[1]
    $stampFromName = $Matches[2]
    $streams = @{}
    $partial = $null
    try {
      if (($folder.Attributes -band $reparse) -ne 0) { throw 'is a link' }
      $items = @(Get-ChildItem -LiteralPath $folder.FullName -Force)
      if ($items.Count -ne 2) { throw 'does not hold exactly surronking.db and backup.json' }
      foreach ($item in $items) {
        if ($allowedFiles -notcontains $item.Name -or $item.PSIsContainer -or ($item.Attributes -band $reparse) -ne 0) { throw 'does not hold exactly surronking.db and backup.json' }
      }
      foreach ($f in $allowedFiles) { $streams[$f] = Open-Checked $name $f }
      $m = Read-Manifest $streams['backup.json']
      if ($m.copy -ne 'live') { throw 'not a live backup' }
      $kind = if ($m.kind) { [string]$m.kind } else { 'pre-deploy' }
      if ($kind -ne $kindFromName) { throw 'name and kind disagree' }
      try { $made = Get-MadeAt $m } catch { throw 'madeAt is not a time' }
      if ($made -gt $now) { throw 'madeAt is in the future' }
      if ($made -gt $now.AddMinutes(-$MinAgeMinutes)) { continue } # may still be written: next hour
      if ([TimeZoneInfo]::ConvertTimeFromUtc($made, $central).ToString('yyyy-MM-dd-HHmm', $inv) -ne $stampFromName) { throw 'the time in the name does not match madeAt' }
      $dbBytes = $streams['surronking.db'].Length
      if ($dbBytes -gt [int64]$MaxBackupMB * 1MB) { throw "larger than $MaxBackupMB MB" }

      # Already copied? Compare by the database's fingerprint, not by name alone.
      $streams['surronking.db'].Position = 0
      $sha = [Security.Cryptography.SHA256]::Create()
      try { $hash = ([BitConverter]::ToString($sha.ComputeHash($streams['surronking.db'])) -replace '-', '').ToLowerInvariant() } finally { $sha.Dispose() }
      $short = $hash.Substring(0, 12)
      if ($have.ContainsKey("$name|$short")) { continue }

      if ($copiesThisRun -ge $MaxCopiesPerRun) { $errors.Add("more than $MaxCopiesPerRun new backups in one hour; the rest wait (is something making fake backups?)"); break }
      if ((Get-VaultBytes) + $dbBytes -gt [int64]$MaxVaultGB * 1GB) { $errors.Add("the vault is at its $MaxVaultGB GB limit; nothing more is copied until old copies are removed"); break }
      if ($drive.AvailableFreeSpace - $dbBytes -lt [int64]$MinFreeGB * 1GB) { $errors.Add("less than $MinFreeGB GB would be left on the vault's drive; nothing copied"); break }
      if ($Check) { $copied.Add("$name (would copy)"); $copiesThisRun++; continue }

      $target = Join-Path $vaultBackups "$name-$short"
      $partial = "$target.partial"
      if (Test-Path -LiteralPath $partial) { Remove-Item -LiteralPath $partial -Recurse -Force }
      New-Item -ItemType Directory -Path $partial | Out-Null
      $streams['surronking.db'].Position = 0
      $copiedHash = Copy-Capped $streams['surronking.db'] (Join-Path $partial 'surronking.db') ([int64]$MaxBackupMB * 1MB)
      if ($copiedHash -ne $hash) { throw 'the database changed while it was copied' }
      $streams['backup.json'].Position = 0
      [void](Copy-Capped $streams['backup.json'] (Join-Path $partial 'backup.json') $maxManifestBytes)
      Rename-Item -LiteralPath $partial -NewName (Split-Path -Leaf $target)
      $partial = $null
      $have["$name|$short"] = $true
      $copied.Add("$name-$short")
      $copiesThisRun++
    } catch {
      # Only the folder's name (it matched the pattern above) and our own reason: never names
      # or text found inside a source folder.
      $reason = $_.Exception.Message
      if ($reason -notmatch '^(is a link|does not hold exactly|not a live backup|name and kind|madeAt is|the time in the name|larger than|backup\.json is|a file is not where|the database changed)') { $reason = 'could not be read' }
      $skipped.Add("${name}: $reason")
      if ($partial -and (Test-Path -LiteralPath $partial)) { Remove-Item -LiteralPath $partial -Recurse -Force -ErrorAction SilentlyContinue }
    } finally {
      foreach ($s in $streams.Values) { $s.Dispose() }
    }
  }
}

# ---- Remove old nightly copies, in the vault only ---------------------------------------
foreach ($folder in @(Get-ChildItem -LiteralPath $vaultBackups -Directory -Force -ErrorAction SilentlyContinue)) {
  try {
    if (($folder.Attributes -band $reparse) -ne 0) { $errors.Add("$($folder.Name) in the vault is a link; left alone"); continue }
    if ($folder.Name.EndsWith('.partial')) { if (-not $Check) { Remove-Item -LiteralPath $folder.FullName -Recurse -Force }; continue }
    if (-not $folder.Name.StartsWith('nightly-')) { continue } # pre-deploy copies are kept forever
    $m = (Get-Content -LiteralPath (Join-Path $folder.FullName 'backup.json') -Raw -Encoding UTF8) | ConvertFrom-Json
    if ($m.kind -ne 'nightly') { continue }
    if ((Get-MadeAt $m) -lt $now.AddDays(-$KeepNightlyDays)) {
      if (-not $Check) { Remove-Item -LiteralPath $folder.FullName -Recurse -Force }
      $pruned.Add($folder.Name)
    }
  } catch {
    $errors.Add("pruning $($folder.Name): $($_.Exception.Message)")
  }
}

# ---- Write down what happened ----------------------------------------------------------
$inVault = @(Get-ChildItem -LiteralPath $vaultBackups -Directory -Force -ErrorAction SilentlyContinue | Where-Object { -not $_.Name.EndsWith('.partial') })
$newest = $null
$newestCopy = $null
foreach ($v in $inVault) {
  try {
    $m = (Get-Content -LiteralPath (Join-Path $v.FullName 'backup.json') -Raw -Encoding UTF8) | ConvertFrom-Json
    $t = Get-MadeAt $m
    if (-not $newest -or $t -gt $newest) { $newest = $t }
  } catch { }
  if (-not $newestCopy -or $v.CreationTimeUtc -gt $newestCopy) { $newestCopy = $v.CreationTimeUtc }
}
$status = [ordered]@{
  at = Format-Time $now
  copies = $inVault.Count
  newest = if ($newest) { Format-Time $newest } else { $null }
  newestCopiedAt = if ($newestCopy) { Format-Time $newestCopy } else { $null }
  vaultMB = [math]::Round((Get-VaultBytes) / 1MB)
  copied = @($copied)
  pruned = @($pruned)
  skipped = @($skipped)
  errors = @($errors)
}
$json = $status | ConvertTo-Json -Depth 3
if ($Check) {
  $json
} else {
  # UTF-8 without a BOM, written next to the file and then moved, so a reader never sees half.
  $file = Join-Path $statusDir 'vault-status.json'
  [IO.File]::WriteAllText("$file.new", $json, (New-Object Text.UTF8Encoding($false)))
  Move-Item -LiteralPath "$file.new" -Destination $file -Force
}
if ($errors.Count) { exit 1 }
