param([Parameter(Mandatory=$true)][string]$Setup)
# Exercise the actual ZIP, without launching any program inside it or touching the registry.
$ErrorActionPreference='Stop'
$repo=Split-Path -Parent $PSScriptRoot
. ([scriptblock]::Create([IO.File]::ReadAllText((Join-Path $repo 'apps/pet/src-tauri/windows/uninstall.ps1'))))
$setupPath=[IO.Path]::GetFullPath($Setup)
if ([IO.Path]::GetFileName($setupPath) -notmatch '^code-musume_([0-9]+\.[0-9]+\.[0-9]+)_x64-setup\.exe$') { throw 'Unexpected setup name' }
$name='code-musume-'+$Matches[1]+'-windows-x64'
$zip=Join-Path ([IO.Path]::GetDirectoryName($setupPath)) ($name+'.zip')
$case=Join-Path $repo ('.test-artifacts/portable-'+[guid]::NewGuid().ToString('N'))
$case=[IO.Path]::GetFullPath($case)
Assert-PlainPath $case
if (Test-Path -LiteralPath $case) { throw 'Fixture already exists' }
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::ExtractToDirectory($zip,$case)
$dir=Join-Path $case $name
Assert-PlainPath $dir
$sentinel=Join-Path $dir 'unrelated.txt'
if (Test-Path -LiteralPath $sentinel) { throw 'Unexpected packaged file' }
[IO.File]::WriteAllText($sentinel,'keep')
Remove-PortableFiles (Join-Path $dir 'code-musume.exe')
if ([IO.File]::ReadAllText($sentinel) -ne 'keep' -or
    [IO.Directory]::GetFileSystemEntries($dir).Length -ne 1 -or
    [IO.Directory]::GetFileSystemEntries($case).Length -ne 1) { throw 'Unexpected portable leftovers' }
Write-Output "PASS portable uninstall, only the unrelated file remains in $dir"
