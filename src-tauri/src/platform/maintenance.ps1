# Embedded in Aurora. All inputs are supplied by the current native process.
$ErrorActionPreference = 'Stop'
if ($env:AURORA_OPERATION -notin @('replace', 'uninstall')) { throw 'Missing operation' }
$updating = $env:AURORA_OPERATION -eq 'replace'
if ($updating -ne [bool]$env:AURORA_TARGET_HASH) { throw 'Invalid operation' }
$live = $env:AURORA_RUNNING_EXE
$owner = Get-Process -Id ([int]$env:AURORA_RUNNING_PID)
if ($owner.Path -ne $live -or [IO.Path]::GetExtension($live) -ne '.exe') { throw 'Unexpected target' }
$next = [IO.Path]::Combine([IO.Path]::GetDirectoryName($live), 'Aurora.update.new.exe')
function Test-AuroraFile([string]$path, [string]$expected) {
    if ($expected -notmatch '^[a-f0-9]{64}$' -or ([IO.File]::GetAttributes($path) -band [IO.FileAttributes]::ReparsePoint)) { throw 'Invalid file' }
    if ((Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash -ne $expected) { throw 'File changed' }
}
Test-AuroraFile $live $env:AURORA_RUNNING_HASH
if (!$updating -and [IO.Path]::GetFileName($live) -ne 'Aurora.exe') { throw 'Unexpected filename' }
if ($updating) {
    Test-AuroraFile $next $env:AURORA_TARGET_HASH
    $sig = Get-AuthenticodeSignature -LiteralPath $next
    if ($sig.Status -ne 'Valid' -or !$sig.TimeStamperCertificate -or [Diagnostics.FileVersionInfo]::GetVersionInfo($next).ProductName -ne 'Aurora') {
        throw 'Signature verification failed'
    }
} else {
    Add-Type -AssemblyName Microsoft.VisualBasic
}
[Console]::Out.WriteLine('READY')
[Console]::Out.Flush()
if (!$owner.WaitForExit(60000)) { exit 1 }
try {
    Test-AuroraFile $live $env:AURORA_RUNNING_HASH
    if ($updating) {
        Test-AuroraFile $next $env:AURORA_TARGET_HASH
        [IO.File]::Replace($next, $live, [System.Management.Automation.Language.NullString]::Value)
        [Diagnostics.Process]::Start($live) | Out-Null
    } else {
        [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($live,'OnlyErrorDialogs','SendToRecycleBin','ThrowException')
        $key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Software\Microsoft\Windows\CurrentVersion\Run', $true)
        if ($key -and $key.GetValue('AuroraPlanner') -eq ('"' + $live + '" --minimized')) {
            $key.DeleteValue('AuroraPlanner', $false)
        }
    }
} catch {
    Add-Type -AssemblyName System.Windows.Forms
    [void][System.Windows.Forms.MessageBox]::Show($_.Exception.Message,'Aurora')
    exit 1
}
