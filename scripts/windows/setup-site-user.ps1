# Gives the live site its own ordinary Windows account (Module 13, "not as administrator").
#
# Why: the owner's account is an administrator, and Windows gives a task that runs as an
# administrator the full administrator rights even when the task asks for normal rights.
# An ordinary account (only in "Users") cannot change Windows, other accounts or programs.
#
# Run ONCE, yourself, in PowerShell opened with "Run as administrator":
#
#   powershell -ExecutionPolicy Bypass -File C:\Projects\surronking\scripts\windows\setup-site-user.ps1
#
# What it does, in order:
#   1. Creates the local account "surronking-site": only in Users, password never expires,
#      hidden from the sign-in screen. You make up its password (asked twice, nothing shows).
#   2. Lets it read but not change anything in C:\Projects (the site cannot change its own code).
#      It can already change C:\SiteData (data and backups), like every account on this PC.
#      Gives it "Log on as a batch job" (a new ordinary account lacks it, so a task set to run
#      while nobody is logged in cannot start), and turns on Task Scheduler's history.
#   Safe to run again: an existing account is reused (you type its password once).
#   3. Stops the live site cleanly, then the old task.
#   4. Reinstalls the "surronking-site" task to run as the new account (install-live-task.ps1).
#   5. Starts it once so Windows creates the account's profile, then copies the site's keys
#      (SK_MATON_KEY, and SK_STRIPE_SECRET_KEY / SK_STRIPE_WEBHOOK_SECRET if you have set them)
#      from YOUR Windows variables into the new account's variables. Values are never shown.
#   6. Restarts it so the keys are loaded, and shows the start log.
# The password goes to Windows and Task Scheduler only: not shown, not saved in a file.
# Keep it in your password manager: you need it only to run install-live-task.ps1 again.
param([string]$SiteUser = 'surronking-site', [string]$TaskName = 'surronking-live')
$ErrorActionPreference = 'Stop'

$me = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
if (-not $me.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    Write-Host 'This window is not an administrator window.'
    Write-Host 'Open the Start menu, type PowerShell, right-click it, choose "Run as administrator", and run this again.'
    exit 1
}
$project = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$projectsRoot = Split-Path $project -Parent
$node = (Get-Command node -ErrorAction Stop).Source
$keyNames = @('SK_MATON_KEY', 'SK_STRIPE_SECRET_KEY', 'SK_STRIPE_WEBHOOK_SECRET')
$dataDir = ((Get-Content (Join-Path $project '.env.live')) | Where-Object { $_ -match '^DATA_DIR=' }) -replace '^DATA_DIR=', ''
$startLog = Join-Path $dataDir 'service\start-log.txt'
function Step($n, $text) { Write-Host ''; Write-Host "Step $n. $text" -ForegroundColor Cyan }

# ---- 1. The account ----
Step 1 "The account $SiteUser"
$account = Get-LocalUser -Name $SiteUser -ErrorAction SilentlyContinue
if ($account) {
    Write-Host "  $SiteUser already exists. Type ITS password (the one you made up earlier)."
    $password = Read-Host -AsSecureString "  Password for $SiteUser"
} else {
    Write-Host "  Make up a new password for $SiteUser (long; save it in your password manager)."
    Write-Host '  Nothing shows while you type. Press Enter after it.'
    while ($true) {
        $password = Read-Host -AsSecureString '  New password'
        $again = Read-Host -AsSecureString '  Same password again'
        $a = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($password))
        $b = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($again))
        $same = ($a -ceq $b) -and $a.Length -ge 12
        $a = $null; $b = $null
        if (-not $same) {
            Write-Host '  The two did not match, or it is shorter than 12 characters. Try again.' -ForegroundColor Yellow
            continue
        }
        # Windows limits: name 20 characters, description 48 (this one is 46).
        try {
            New-LocalUser -Name $SiteUser -Password $password -FullName 'surronking.com site' `
                -Description 'Runs the surronking.com live site. No sign-in.' `
                -PasswordNeverExpires -UserMayNotChangePassword | Out-Null
            break
        } catch {
            Write-Host "  Windows did not accept it: $($_.Exception.Message)" -ForegroundColor Yellow
            Write-Host '  Nothing was created. Try another password.' -ForegroundColor Yellow
        }
    }
    Write-Host "  Created $SiteUser."
}
function Test-InGroup($group) {
    # Lists the group and looks for the account (asking for a missing member can stop the script).
    @(Get-LocalGroupMember -Group $group | Where-Object { $_.Name -like "*\$SiteUser" }).Count -gt 0
}
if (-not (Test-InGroup 'Users')) { Add-LocalGroupMember -Group 'Users' -Member $SiteUser }
foreach ($group in 'Administrators', 'Remote Desktop Users') {
    if (Test-InGroup $group) { throw "$SiteUser is in $group. It must only be in Users." }
}
$hide = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon\SpecialAccounts\UserList'
if (-not (Test-Path $hide)) { New-Item -Path $hide -Force | Out-Null }
New-ItemProperty -Path $hide -Name $SiteUser -Value 0 -PropertyType DWord -Force | Out-Null
$sid = (Get-LocalUser -Name $SiteUser).SID.Value
Write-Host "  Only in Users; hidden from the sign-in screen."

# ---- 2. Read-only code ----
Step 2 "$SiteUser may read but not change $projectsRoot"
# Only the "change" rights: write data, add files/folders, write attributes, delete. Never
# "Synchronize": Windows needs it just to open a folder or start a program. icacls adds it to
# every rule it writes (that is what broke the earlier versions), so this uses .NET, which
# leaves it out of a deny rule. Any earlier rule for the account is removed first.
$identity = New-Object Security.Principal.SecurityIdentifier($sid)
$folder = Get-Item $projectsRoot
$acl = $folder.GetAccessControl('Access')   # the access list only; the owner is left alone
$acl.PurgeAccessRules($identity)
$changeRights = [Security.AccessControl.FileSystemRights]'WriteData, AppendData, WriteExtendedAttributes, WriteAttributes, Delete, DeleteSubdirectoriesAndFiles'
$acl.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($identity, $changeRights, 'ContainerInherit, ObjectInherit', 'None', 'Deny')))
$folder.SetAccessControl($acl)
$rule = @((Get-Item $projectsRoot).GetAccessControl('Access').GetAccessRules($true, $false, [Security.Principal.SecurityIdentifier]) | Where-Object { $_.IdentityReference.Value -eq $sid })
if ($rule.Count -ne 1 -or ([int]$rule[0].FileSystemRights -band 0x100000) -or $rule[0].AccessControlType -ne 'Deny') {
    throw "The rule on $projectsRoot is not as expected. Tell Claude this message."
}
Write-Host ('  Done (blocks changes only, mask 0x{0:X}).' -f [int]$rule[0].FileSystemRights)

# ---- 2b. "Log on as a batch job": needed to start while nobody is logged in ----
Step '2b' "$SiteUser may start tasks while nobody is logged in (""Log on as a batch job"")"
# Through Windows' own security-policy functions, by the account's SID (account-rights.ps1).
# (The first version used secedit's text export, which can list an account by name instead of
# SID, so its check could not find the account even when the right was there.)
. (Join-Path $PSScriptRoot 'account-rights.ps1')
$before = [SurronkingLsa]::Rights($sid)
Write-Host "  Rights it has now: $(if ($before) { $before -join ', ' } else { 'none' })"
if ($before -notcontains 'SeBatchLogonRight') {
    try {
        [SurronkingLsa]::Add($sid, 'SeBatchLogonRight')
    } catch {
        Write-Host "  Windows refused: $($_.Exception.InnerException.Message)" -ForegroundColor Red
    }
}
$after = [SurronkingLsa]::Rights($sid)
if ($after -notcontains 'SeBatchLogonRight') {
    Write-Host ''
    Write-Host '  The right is still missing. The live site is untouched (still running).' -ForegroundColor Red
    Write-Host '  Copy this to Claude. Or give it by hand: Start, type secpol.msc, Enter; Local Policies >'
    Write-Host "  User Rights Assignment > Log on as a batch job > Add User or Group > $SiteUser > OK, OK."
    exit 1
}
Write-Host "  Rights it has now: $($after -join ', ')"
# Keep Task Scheduler's own history, so a task that fails to start says why.
wevtutil set-log Microsoft-Windows-TaskScheduler/Operational /enabled:true | Out-Null

# ---- 3. Stop the live site cleanly, then the old task ----
Step 3 'Stopping the live site cleanly, then the old task'
Push-Location $project
try {
    & $node tools/live.ts stop
} finally { Pop-Location }
if (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue) { Stop-ScheduledTask -TaskName $TaskName }
# A service started by hand (not by the task) still holds the lock: end it too (its server is stopped).
$lock = Join-Path $dataDir 'service\service.lock'
if (Test-Path $lock) {
    $lockPid = [int](Get-Content $lock -Raw).Trim()
    $proc = Get-Process -Id $lockPid -ErrorAction SilentlyContinue
    if ($proc -and $proc.ProcessName -eq 'node') { Stop-Process -Id $lockPid -Force; Write-Host "  Ended the hand-started service (process $lockPid)." }
}
Start-Sleep -Seconds 3

# ---- 4. Reinstall the task for the new account ----
Step 4 "Installing the task to run as $env:COMPUTERNAME\$SiteUser"
& (Join-Path $PSScriptRoot 'install-live-task.ps1') -TaskName $TaskName -User "$env:COMPUTERNAME\$SiteUser" -Password $password
if (-not $?) { throw 'The task was not installed (see above).' }
$task = Get-ScheduledTask -TaskName $TaskName
if ($task.Principal.UserId -notmatch [regex]::Escape($SiteUser)) { throw "The task runs as $($task.Principal.UserId), not $SiteUser." }

# ---- 5. First start (creates the profile), then copy the keys ----
Step 5 "First start, then copying the keys into $SiteUser's variables (values are never shown)"
Start-ScheduledTask -TaskName $TaskName
$hive = "Registry::HKEY_USERS\$sid"
for ($i = 0; $i -lt 60 -and -not (Test-Path "$hive\Environment"); $i++) { Start-Sleep -Seconds 1 }
if (-not (Test-Path "$hive\Environment")) {
    $info = Get-ScheduledTaskInfo -TaskName $TaskName
    Write-Host ''
    Write-Host "The task did not start as $SiteUser within a minute." -ForegroundColor Red
    Write-Host ("  Last run: {0}, result 0x{1:X}" -f $info.LastRunTime, $info.LastTaskResult)
    Write-Host '  Windows sign-in failures for the account (last 10 minutes):'
    Get-WinEvent -FilterHashtable @{ LogName = 'Security'; Id = 4625; StartTime = (Get-Date).AddMinutes(-10) } -ErrorAction SilentlyContinue |
        Where-Object { $_.Message -match [regex]::Escape($SiteUser) } | Select-Object -First 3 | ForEach-Object {
            ($_.Message -split "`n") | Where-Object { $_ -match 'Failure Reason|Status:|Sub Status|Logon Type' } | ForEach-Object { '    ' + $_.Trim() }
        }
    Write-Host '  Task Scheduler (last 10 minutes):'
    Get-WinEvent -FilterHashtable @{ LogName = 'Microsoft-Windows-TaskScheduler/Operational'; StartTime = (Get-Date).AddMinutes(-10) } -ErrorAction SilentlyContinue |
        Where-Object { $_.Message -match 'surronking' } | Select-Object -First 5 | ForEach-Object { "    $($_.Id): $(($_.Message -split "`n")[0].Trim())" }
    Write-Host ''
    Write-Host 'The live site is stopped. Copy everything above to Claude; Claude starts the site again.' -ForegroundColor Red
    exit 1
}
foreach ($name in $keyNames) {
    $value = [Environment]::GetEnvironmentVariable($name, 'User')
    if ($value) {
        New-ItemProperty -Path "$hive\Environment" -Name $name -Value $value -PropertyType String -Force | Out-Null
        Write-Host "  $name copied."
    } else {
        Write-Host "  $name is not set in your variables: skipped."
    }
    $value = $null
}

# ---- 6. Restart so the keys are loaded ----
Step 6 'Restarting the site so it has its keys'
Push-Location $project
try { & $node tools/live.ts stop } finally { Pop-Location }
Stop-ScheduledTask -TaskName $TaskName
Start-Sleep -Seconds 3
$linesBefore = @(Get-Content $startLog).Count
Start-ScheduledTask -TaskName $TaskName
for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Seconds 1
    $new = @(Get-Content $startLog) | Select-Object -Skip $linesBefore
    if (($new -join ' ') -match 'server started') { break }
}
$password.Dispose()
Write-Host ''
Write-Host 'Last lines of the start log:' -ForegroundColor Cyan
Get-Content $startLog -Tail 4
Write-Host ''
Write-Host "Done. Tell Claude it has run; Claude checks the start log says 'rights: normal' and runs the live check."
