$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force -Path dist | Out-Null
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$vb = Get-ChildItem "$env:WINDIR\Microsoft.NET\assembly\GAC_MSIL\Microsoft.VisualBasic\v4.0_*\Microsoft.VisualBasic.dll" | Select-Object -First 1
if (!$vb) { throw "Visual Basic runtime not found" }
& $compiler /nologo /codepage:65001 /target:winexe /platform:x64 /win32icon:aurora-logo.ico /out:dist\Uninstall-Windows.exe "/reference:$($vb.FullName)" /reference:System.Windows.Forms.dll uninstall\Uninstall-Aurora.cs
if ($LASTEXITCODE -ne 0) { throw "Uninstall-Aurora compilation failed" }
