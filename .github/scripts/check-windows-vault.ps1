# Only run against a disposable GitHub-hosted Windows profile.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted') {
    throw 'A fresh hosted runner is required.'
}
$source = Get-Content -LiteralPath 'installer.iss' -Raw
foreach ($task in 'desktopicon','startmenu') {
    $line = ($source -split '\r?\n' | Where-Object { $_.StartsWith('Name: "' + $task + '";') })
    if (!$line -or $line -match 'unchecked') { throw "Missing default shortcut: $task" }
}
if ($source -notmatch 'MB_YESNO, IDYES\) <> IDNO' -or $source -match 'DelTree\(') {
    throw 'The uninstaller must preserve user files by default'
}
$setup = Join-Path $PWD 'dist\Aurora.exe'
$app = Join-Path $env:LOCALAPPDATA 'Programs\Aurora'
$docs = Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'AuroraKasa'
$legacy = Join-Path $env:LOCALAPPDATA 'Aurora\AuroraKasa'
foreach ($path in $app, $docs, $legacy) {
    if (Test-Path -LiteralPath $path) { throw "Unexpected pre-existing directory $path" }
}
function Invoke-AuroraSetup([string]$file) {
    $result = Start-Process -FilePath $file -ArgumentList '/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART' -PassThru -Wait
    if ($result.ExitCode -ne 0) { throw "Installer exit $($result.ExitCode)" }
}
function Assert-AuroraVault([string]$expected) {
    $actual = [IO.File]::ReadAllText("$app\vault.path").Trim()
    if ($actual -ne $expected -or !(Test-Path -LiteralPath $expected -PathType Container)) {
        throw "Expected $expected, found $actual"
    }
}
foreach ($mode in 'fresh', 'legacy-migrate') {
    if ($mode -eq 'legacy-migrate') {
        New-Item -Path $legacy -ItemType Directory -Force | Out-Null
        [IO.File]::WriteAllText("$legacy\prior.md", 'existing')
    }
    Invoke-AuroraSetup $setup
    Assert-AuroraVault $docs
    foreach ($folder in 'DesktopDirectory','Programs') {
        $link = Join-Path ([Environment]::GetFolderPath($folder)) 'Aurora.lnk'
        if (!(Test-Path -LiteralPath $link)) { throw "Missing default shortcut $folder" }
    }
    $marker = Join-Path $docs 'Örnek not.md'
    [IO.File]::WriteAllText($marker, 'koru')
    Invoke-AuroraSetup $setup
    Assert-AuroraVault $docs
    if (!(Test-Path "$app\Aurora.exe")) { throw 'Missing application after upgrade' }
    Invoke-AuroraSetup "$app\unins000.exe"
    if ((Test-Path "$app\Aurora.exe") -or (Test-Path "$app\vault.path")) { throw 'Uninstall failed' }
    if ([IO.File]::ReadAllText($marker) -ne 'koru') { throw 'User data changed' }
}
if ([IO.File]::ReadAllText("$docs\prior.md") -ne 'existing' -or
    [IO.File]::ReadAllText("$docs\Örnek not.md") -ne 'koru') { throw 'Migrated vault data missing' }
