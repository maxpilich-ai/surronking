$Root = Join-Path $env:TEMP "vault-fp3-$PID"
New-Item -ItemType Directory -Force (Join-Path $Root 'private') | Out-Null
Set-Content (Join-Path $Root 'plain.db') 'x'
Set-Content (Join-Path $Root 'private\a.db') 'PRIVATE'
cmd /c mklink /J (Join-Path $Root 'nightly-x') (Join-Path $Root 'private') > $null
$code = Get-Content 'C:\Projects\surronking\scripts\windows\backup-vault.ps1' -Raw
Add-Type -TypeDefinition ([regex]::Match($code, "(?s)Add-Type -TypeDefinition @'\r?\n(.*?)\r?\n'@").Groups[1].Value)

# The same test as the job: open, ask Windows where the file really is, compare.
function Test-Where([string]$Path) {
  $s = New-Object IO.FileStream($Path, 'Open', 'Read', 'Read')
  try { $final = [SurronkingVault]::FinalPath($s.SafeFileHandle) } finally { $s.Dispose() }
  $ok = [string]::Equals($final, "\\?\$Path", [StringComparison]::OrdinalIgnoreCase)
  "{0,-60} real place {1}  -> {2}" -f $Path.Substring($Root.Length), $final.Substring(4 + $Root.Length), $(if ($ok) { 'accepted' } else { 'REFUSED' })
}
Test-Where (Join-Path $Root 'plain.db')
Test-Where (Join-Path $Root 'nightly-x\a.db')
cmd /c rmdir (Join-Path $Root 'nightly-x')
Remove-Item -Recurse -Force $Root
