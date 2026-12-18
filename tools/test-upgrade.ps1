# Only the disposable Windows runner may install a released binary or create a fake credential.
param(
    [Parameter(Mandatory=$true)][string]$Setup,
    [Parameter(Mandatory=$true)][string]$Previous,
    [Parameter(Mandatory=$true)][ValidateSet('default','update')][string]$Route
)
$ErrorActionPreference='Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:MUSUME_RUNNER -ne 'github-hosted') {
    throw 'Cross-version installation requires a clean GitHub-hosted Windows runner.'
}
$repo=Split-Path -Parent $PSScriptRoot
. ([scriptblock]::Create([IO.File]::ReadAllText((Join-Path $repo 'apps/pet/src-tauri/windows/package.ps1'))))
$version=(Get-Content -LiteralPath (Join-Path $repo 'apps/pet/src-tauri/tauri.conf.json') -Raw -Encoding UTF8|ConvertFrom-Json).version
$from=switch (Get-PackageDigest $Previous) {
    '6f354c422ecc0fd5a9aea6d3cf996bcc10cd98653b467dbaef104cde11c7bd0c' {'0.2.0'}
    '9c3a10a16b4c9f45aed75ca791bc889f953ff80a81fea928cdb047bf79b86a2e' {'0.2.1'}
    default { throw 'Previous installer SHA-256 mismatch' }
}
if ([version]$version -le [version]$from -or [IO.Path]::GetFileName($Setup) -cne "code-musume_$($version)_x64-setup.exe") { throw 'No newer setup to test' }
$reg='HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\code-musume'
$run='HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
if ((Test-Path -LiteralPath $reg) -or (Get-ItemProperty -LiteralPath $run -Name CodeMusume -ErrorAction SilentlyContinue)) {throw 'Not a clean runner'}
$case=Join-Path $repo ('.test-artifacts/upgrade-'+[guid]::NewGuid().ToString('N'))
$dir=Join-Path $case 'old app'
$project=Join-Path $case 'project'
$profileRoot=Join-Path $case 'mock user'
$env:CODE_MUSUME_DATA_DIR=Join-Path $case 'runtime'
$env:CODE_MUSUME_CONFIG_DIR=Join-Path $case 'config'
$cli=Join-Path $dir 'code-musume-hook.exe'
$exe=Join-Path $dir 'pet.exe'
$auto='"'+$exe+'"'
$url='https://upgrade-'+[guid]::NewGuid().ToString('N')+'.invalid/v1'
$sha=[Security.Cryptography.SHA256]::Create()
try {
    $hash=$sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($url+'/chat/completions'))
    $key='CodeMusume/Banter/release/'+[BitConverter]::ToString($hash).Replace('-','').ToLowerInvariant()
} finally { $sha.Dispose() }
$created=$false
$checks=[Collections.Generic.List[string]]::new()
function Require-Upgrade($Condition,[string]$Label) {
    if (!$Condition) {throw "Upgrade failed: $Label"}
    Write-Output "PASS $Label"
    $checks.Add($Label)
}
function Invoke-Setup([string]$File,[string[]]$Options) {
    $p=Start-Process -FilePath $File -ArgumentList $Options -WindowStyle Hidden -PassThru
    if (!$p.WaitForExit(120000) -or $p.ExitCode -ne 0) {throw "Installer failed: $([IO.Path]::GetFileName($File))"}
}
function Invoke-FixtureHooks([string]$Action) {
    $original=$env:USERPROFILE
    try {
        $env:USERPROFILE=$profileRoot
        foreach ($agent in 'codex','claude-code') {
            foreach ($scope in 'user','project') {
                $root=if ($scope -eq 'user') {$profileRoot} else {$project}
                $params=@($Action,'--agent',$agent,'--scope',$scope,'--cwd',$project,'--runtime','release')
                $output=& $cli @params
                if ($LASTEXITCODE) {throw "Hook $Action failed: $agent $scope"}
                $result=($output -join [Environment]::NewLine)|ConvertFrom-Json
                if (!$result.target.StartsWith($root+'\',[StringComparison]::OrdinalIgnoreCase)) {throw 'Unexpected hook target'}
                if ($Action -eq 'install') {
                    & $cli @params --confirm --expected-digest $result.digest | Out-Null
                    if ($LASTEXITCODE) {throw "Old CLI installation failed: $agent $scope"}
                } elseif (!$result.installed) {throw "Missing hook: $agent $scope"}
            }
            if ($Action -eq 'status') { Require-Upgrade $true "$agent user and project hooks still connected" }
        }
    } finally { $env:USERPROFILE=$original }
}
New-Item -ItemType Directory -Path $project,$profileRoot,(Join-Path $env:CODE_MUSUME_CONFIG_DIR 'characters\sample') -Force | Out-Null
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$passed=$false
try {
    Invoke-Setup $Previous @('/S',('/D='+$dir))
    $before=Get-ItemProperty -LiteralPath $reg
    Require-Upgrade ($before.DisplayVersion -eq $from -and $before.InstallLocation.Trim('"') -eq $dir) 'previous version installed in a custom path'
    $oldHash=Get-PackageDigest $exe
    Invoke-FixtureHooks 'install'
    [IO.File]::WriteAllText((Join-Path $project '.codex\config.toml'),'[hooks.state.fixture]')
    [IO.File]::WriteAllText((Join-Path $env:CODE_MUSUME_CONFIG_DIR 'config.json'),'{"schemaVersion":1,"autostart":true,"renderer":"dom","reducedMotion":true}')
    $banter=@{enabled=$false;idleEnabled=$false;protocol='open-ai';baseUrl=$url;nickname='fixture';model='mock';promptCache=$false}
    [IO.File]::WriteAllText((Join-Path $env:CODE_MUSUME_CONFIG_DIR 'banter.json'),($banter|ConvertTo-Json))
    [IO.File]::WriteAllText((Join-Path $env:CODE_MUSUME_CONFIG_DIR 'characters\sample\musume.json'),'{"id":"sample"}')
    $files=@(Get-ChildItem -LiteralPath $project,$profileRoot,$env:CODE_MUSUME_CONFIG_DIR,$env:CODE_MUSUME_DATA_DIR -Recurse -Force -File)
    $receipts=@(Get-ChildItem -LiteralPath (Join-Path $env:CODE_MUSUME_DATA_DIR 'installs') -Filter '*.json')
    Require-Upgrade ($files.Count -ge 12 -and $receipts.Count -eq 4) 'both scopes, receipts, trust, settings and imported data present'
    $hashes=@{}
    foreach($f in $files){$hashes[$f.FullName]=Get-PackageDigest $f.FullName}
    if (!(Test-Path -LiteralPath $run)) { New-Item -Path $run -Force | Out-Null }
    New-ItemProperty -LiteralPath $run -Name CodeMusume -Value $auto -PropertyType String | Out-Null
    & cmdkey.exe "/generic:$key" '/user:fixture' '/pass:mock-only' | Out-Null
    if($LASTEXITCODE){throw 'Could not write isolated test credential'}
    $created=$true
    Require-Upgrade ((& cmdkey.exe "/list:$key" | Out-String).Contains($key)) 'fake credential present before upgrade'

    # Exercise both installer paths. Omit /R so no production desktop app runs in CI.
    if ($Route -eq 'default') { Invoke-Setup $Setup @('/P') }
    else { Invoke-Setup $Setup @('/P','/UPDATE') }
    $after=Get-ItemProperty -LiteralPath $reg
    Require-Upgrade ($after.DisplayVersion -eq $version -and (Get-PackageDigest $exe) -ne $oldHash) 'new application version installed'
    Require-Upgrade ($after.InstallLocation -eq $before.InstallLocation -and $after.UninstallString -eq $before.UninstallString) 'original paths retained'
    Require-Upgrade ((Get-ItemProperty -LiteralPath $run -Name CodeMusume).CodeMusume -eq $auto) 'autostart retained'
    Require-Upgrade ((& cmdkey.exe "/list:$key" | Out-String).Contains($key)) 'fake credential retained'
    foreach($file in $hashes.Keys) {
        if ((Get-PackageDigest $file) -ne $hashes[$file]) {throw "Changed file: $([IO.Path]::GetFileName($file))"}
    }
    Require-Upgrade ($true) 'configuration, characters, trust, hooks and receipts unchanged byte for byte'
    Invoke-FixtureHooks 'status'
    $passed=$true
} finally {
    if ($created) { & cmdkey.exe "/delete:$key" | Out-Null }
    if ((Get-ItemProperty -LiteralPath $run -Name CodeMusume -ErrorAction SilentlyContinue).CodeMusume -eq $auto) {
        Remove-ItemProperty -LiteralPath $run -Name CodeMusume
    }
    $uninstaller=Join-Path $dir 'uninstall.exe'
    if ([IO.File]::Exists($uninstaller)) {
        Invoke-Setup $uninstaller @('/S','/MUSUME_PURGE')
        $deadline=[DateTime]::UtcNow.AddSeconds(30)
        while (((Test-Path -LiteralPath $reg) -or (Test-Path -LiteralPath $exe)) -and [DateTime]::UtcNow -lt $deadline) {
            Start-Sleep -Milliseconds 200
        }
        if ((Test-Path -LiteralPath $reg) -or (Test-Path -LiteralPath $exe)) {throw 'Upgrade fixture cleanup failed'}
    }
    @{route=$Route;from=$from;to=$version;passed=$passed;checks=$checks}|ConvertTo-Json|Set-Content -LiteralPath (Join-Path $case 'result.json') -Encoding UTF8
}
