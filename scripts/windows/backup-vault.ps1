<#
  surronking.com: copy finished live backups into the vault (second pre-launch audit, 2026-12-10).

  Runs every hour as SYSTEM (task "surronking-backup-vault", made by install-backup-vault.ps1),
  from the copy of this script inside the vault, which only administrators can change.

  Why it is built this way. The first design (withdrawn) changed rights on, and deleted, folders
  the site's own account can write; that account could swap a folder for a link and make SYSTEM
  act on any folder of the PC. So this script:
    - only READS the backup folder (-Source). It never changes, deletes or creates anything there;
    - skips anything that is a link (reparse point) at every level, and anything that doesn't look
      exactly like a finished live backup: a folder named nightly-... or pre-deploy-..., holding
      only surronking.db and backup.json, plain files, copy "live", made over an hour ago, and
      under a size limit (a fake huge "backup" can't fill the disk);
    - writes only inside the vault (-Vault), which only SYSTEM, administrators and the owner can
      open. It never replaces a copy that is already there. A copy is written under a temporary
      name, checked byte for byte against the source, and only then given its real name;
    - deletes only in the vault: nightly copies older than -KeepNightlyDays. Pre-deploy copies are
      kept forever (owner, 2026-12-10).
  It writes what it did to <Vault>\status\vault-status.json, which the site's Health page reads.

  -Check runs everything except copying and deleting, and prints what it would do.
#>
param(
  [Parameter(Mandatory = $true)][string]$Source,
  [Parameter(Mandatory = $true)][string]$Vault,
  [int]$KeepNightlyDays = 14,
  [int]$MinAgeMinutes = 60,
  [int]$MaxBackupMB = 2048,
  [switch]$Check
)
$ErrorActionPreference = 'Stop'
$reparse = [IO.FileAttributes]::ReparsePoint
$namePattern = '^(nightly|pre-deploy)-[0-9]{4}-[0-9]{2}-[0-9]{2}-[0-9]{4}(-[a-z0-9-]+)?$'
$allowedFiles = @('surronking.db', 'backup.json')
$now = [DateTime]::UtcNow
$copied = New-Object System.Collections.Generic.List[string]
$pruned = New-Object System.Collections.Generic.List[string]
$skipped = New-Object System.Collections.Generic.List[string]
$errors = New-Object System.Collections.Generic.List[string]

function Test-Link([string]$Path) {
  # True when the path, or any folder above it, is a link (junction or symbolic link).
  $p = [IO.Path]::GetFullPath($Path)
  while ($p) {
    if (Test-Path -LiteralPath $p) {
      if (((Get-Item -LiteralPath $p -Force).Attributes -band $reparse) -ne 0) { return $true }
    }
    $parent = [IO.Path]::GetDirectoryName($p)
    if ($parent -eq $p) { break }
    $p = $parent
  }
  return $false
}

function Read-Manifest([string]$File) {
  try { return (Get-Content -LiteralPath $File -Raw -Encoding UTF8) | ConvertFrom-Json } catch { return $null }
}

function Get-MadeAt($Manifest) {
  # ConvertFrom-Json in PowerShell 5.1 may already turn the time into a DateTime.
  if ($Manifest.madeAt -is [DateTime]) { return $Manifest.madeAt.ToUniversalTime() }
  return [DateTime]::Parse([string]$Manifest.madeAt, [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::AdjustToUniversal -bor [Globalization.DateTimeStyles]::AssumeUniversal)
}

function Test-SameBytes([string]$A, [string]$B) {
  return (Get-FileHash -LiteralPath $A -Algorithm SHA256).Hash -eq (Get-FileHash -LiteralPath $B -Algorithm SHA256).Hash
}

# Why a source folder is not copied, or $null when it is a finished live backup.
function Get-SkipReason([IO.DirectoryInfo]$Folder) {
  if (($Folder.Attributes -band $reparse) -ne 0) { return 'is a link' }
  if ($Folder.Name -notmatch $namePattern) { return 'not a live backup name' }
  $items = @(Get-ChildItem -LiteralPath $Folder.FullName -Force)
  foreach ($item in $items) {
    if (($item.Attributes -band $reparse) -ne 0) { return "holds a link ($($item.Name))" }
    if ($item.PSIsContainer) { return "holds a folder ($($item.Name))" }
    if ($allowedFiles -notcontains $item.Name) { return "holds an unexpected file ($($item.Name))" }
  }
  foreach ($f in $allowedFiles) { if (-not ($items | Where-Object { $_.Name -eq $f })) { return "is missing $f" } }
  $bytes = ($items | Measure-Object -Property Length -Sum).Sum
  if ($bytes -gt [int64]$MaxBackupMB * 1MB) { return "is larger than $MaxBackupMB MB" }
  $m = Read-Manifest (Join-Path $Folder.FullName 'backup.json')
  if (-not $m) { return 'backup.json is not readable' }
  if ($m.copy -ne 'live') { return 'not a live backup' }
  $kind = if ($m.kind) { [string]$m.kind } else { 'pre-deploy' }
  if (-not $Folder.Name.StartsWith("$kind-")) { return 'name and kind disagree' }
  try { $made = Get-MadeAt $m } catch { return 'madeAt is not a time' }
  if ($made -gt $now.AddMinutes(-$MinAgeMinutes)) { return 'too new (may still be written)' }
  return $null
}

# ---- Safety checks before anything is done -----------------------------------------------
if (-not (Test-Path -LiteralPath $Vault -PathType Container)) { throw "The vault $Vault does not exist. Run install-backup-vault.ps1." }
if (Test-Link $Vault) { throw "The vault $Vault is, or is inside, a link. Nothing done." }
if (Test-Link $Source) { throw "The backup folder $Source is, or is inside, a link. Nothing done." }
$vaultBackups = Join-Path $Vault 'backups'
$statusDir = Join-Path $Vault 'status'
foreach ($d in @($vaultBackups, $statusDir)) {
  if (-not (Test-Path -LiteralPath $d)) { if (-not $Check) { New-Item -ItemType Directory -Path $d | Out-Null } }
  elseif (Test-Link $d) { throw "$d is a link. Nothing done." }
}

# ---- Copy new finished backups -----------------------------------------------------------
if (Test-Path -LiteralPath $Source -PathType Container) {
  foreach ($folder in @(Get-ChildItem -LiteralPath $Source -Directory -Force)) {
    try {
      $target = Join-Path $vaultBackups $folder.Name
      if (Test-Path -LiteralPath $target) { continue } # already in the vault: never replaced
      $why = Get-SkipReason $folder
      if ($why) {
        if ($folder.Name -match '^(nightly|pre-deploy)-' -or ($folder.Attributes -band $reparse) -ne 0) { $skipped.Add("$($folder.Name): $why") }
        continue
      }
      if ($Check) { $copied.Add("$($folder.Name) (would copy)"); continue }
      $partial = "$target.partial"
      if (Test-Path -LiteralPath $partial) { Remove-Item -LiteralPath $partial -Recurse -Force }
      New-Item -ItemType Directory -Path $partial | Out-Null
      foreach ($f in $allowedFiles) {
        $from = Join-Path $folder.FullName $f
        $to = Join-Path $partial $f
        [IO.File]::Copy($from, $to)
        if (-not (Test-SameBytes $from $to)) { throw "$f changed while it was copied" }
      }
      Rename-Item -LiteralPath $partial -NewName $folder.Name
      $copied.Add($folder.Name)
    } catch {
      $errors.Add("$($folder.Name): $($_.Exception.Message)")
    }
  }
} else {
  $errors.Add("the backup folder $Source does not exist")
}

# ---- Remove old nightly copies, in the vault only ---------------------------------------
foreach ($folder in @(Get-ChildItem -LiteralPath $vaultBackups -Directory -Force -ErrorAction SilentlyContinue)) {
  try {
    if (($folder.Attributes -band $reparse) -ne 0) { $errors.Add("$($folder.Name) in the vault is a link; left alone"); continue }
    if ($folder.Name.EndsWith('.partial')) { if (-not $Check) { Remove-Item -LiteralPath $folder.FullName -Recurse -Force }; continue }
    if (-not $folder.Name.StartsWith('nightly-')) { continue } # pre-deploy copies are kept forever
    $m = Read-Manifest (Join-Path $folder.FullName 'backup.json')
    if (-not $m -or $m.kind -ne 'nightly') { continue }
    if ((Get-MadeAt $m) -lt $now.AddDays(-$KeepNightlyDays)) {
      if (-not $Check) { Remove-Item -LiteralPath $folder.FullName -Recurse -Force }
      $pruned.Add($folder.Name)
    }
  } catch {
    $errors.Add("pruning $($folder.Name): $($_.Exception.Message)")
  }
}

# ---- Write down what happened ----------------------------------------------------------
$inVault = @(Get-ChildItem -LiteralPath $vaultBackups -Directory -Force -ErrorAction SilentlyContinue | Where-Object { -not $_.Name.EndsWith('.partial') } | ForEach-Object { $_.Name } | Sort-Object)
$newest = $inVault | ForEach-Object {
  $m = Read-Manifest (Join-Path (Join-Path $vaultBackups $_) 'backup.json')
  if ($m) { try { Get-MadeAt $m } catch { } }
} | Sort-Object | Select-Object -Last 1
$status = [ordered]@{
  at = $now.ToString('yyyy-MM-ddTHH:mm:ssZ')
  copies = $inVault.Count
  newest = if ($newest) { $newest.ToString('yyyy-MM-ddTHH:mm:ssZ') } else { $null }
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
