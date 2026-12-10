# Run by protect-backups.ps1 AS THE SITE'S ACCOUNT (surronking-site), once, right after the
# backup folders are protected. Checks two things from the site's side:
#   - it can still make a backup: create a folder, write, change and delete its own files, and
#     delete its own new folder (the nightly backup and the off-PC copy need exactly this);
#   - it cannot touch a sealed backup: the "canary" folder protect-backups.ps1 made and sealed
#     (a throwaway folder with one small file, never a real backup).
# Writes one line per check, "PASS ..." or "FAIL ...", to -Out. Changes nothing else.
param(
    # The folders, separated by | (powershell -File passes one plain string).
    [Parameter(Mandatory = $true)][string]$Roots,
    [Parameter(Mandatory = $true)][string]$CanaryName,
    [Parameter(Mandatory = $true)][string]$Out
)
$lines = New-Object System.Collections.Generic.List[string]
function Check([string]$what, [bool]$shouldWork, [scriptblock]$action) {
    # A "must be refused" check means nothing if the canary is already gone (an earlier check
    # wrongly succeeded): that counts as a failure, never as a pass.
    if (-not $shouldWork -and -not (Test-Path -LiteralPath (Join-Path $canary 'canary.txt'))) {
        $lines.Add("FAIL  $what (could not test: the canary was already changed or gone)")
        return
    }
    $worked = $true
    try { & $action } catch { $worked = $false }
    $ok = $worked -eq $shouldWork
    $lines.Add("$(if ($ok) { 'PASS' } else { 'FAIL' })  $what ($(if ($worked) { 'allowed' } else { 'refused' }))")
}

foreach ($root in $Roots -split '\|') {
    $own = Join-Path $root "zz-access-test-$PID"
    $file = Join-Path $own 'test.txt'
    Check "$root : make a new folder" $true { New-Item -ItemType Directory -Path $own -ErrorAction Stop | Out-Null }
    Check "$root : write a file in it" $true { [IO.File]::WriteAllText($file, 'test') }
    Check "$root : change that file" $true { [IO.File]::AppendAllText($file, ' more') }
    Check "$root : delete that file" $true { Remove-Item -LiteralPath $file -Force -ErrorAction Stop }
    Check "$root : delete its own new folder" $true { Remove-Item -LiteralPath $own -Recurse -Force -ErrorAction Stop }

    $canary = Join-Path $root $CanaryName
    $canaryFile = Join-Path $canary 'canary.txt'
    Check "$root : read a sealed backup" $true { [IO.File]::ReadAllText($canaryFile) | Out-Null }
    Check "$root : give itself rights to a sealed backup" $false {
        $acl = (Get-Item -LiteralPath $canary).GetAccessControl('Access')
        $me = [Security.Principal.WindowsIdentity]::GetCurrent().User
        $acl.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($me, 'FullControl', 'Allow')))
        (Get-Item -LiteralPath $canary).SetAccessControl($acl)
    }
    Check "$root : take ownership of a sealed backup" $false {
        $acl = (Get-Item -LiteralPath $canary).GetAccessControl('Owner')
        $acl.SetOwner([Security.Principal.WindowsIdentity]::GetCurrent().User)
        (Get-Item -LiteralPath $canary).SetAccessControl($acl)
    }
    Check "$root : change a sealed backup's file" $false { [IO.File]::AppendAllText($canaryFile, 'x') }
    Check "$root : add a file to a sealed backup" $false { [IO.File]::WriteAllText((Join-Path $canary 'added.txt'), 'x') }
    Check "$root : delete a sealed backup's file" $false { [IO.File]::Delete($canaryFile); if (Test-Path -LiteralPath $canaryFile) { throw 'still there' } }
    Check "$root : rename a sealed backup" $false { [IO.Directory]::Move($canary, "$canary-renamed") }
    Check "$root : delete a sealed backup" $false { [IO.Directory]::Delete($canary, $true) }
}
$lines.Add("ran as $([Security.Principal.WindowsIdentity]::GetCurrent().Name)")
[IO.File]::WriteAllLines($Out, $lines)
