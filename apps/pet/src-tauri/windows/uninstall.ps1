# Embedded in the app. Loading this file alone performs no action.
function Assert-PlainPath([string]$Path) {
    if (!$Path -or ![IO.Path]::IsPathRooted($Path) -or
        [IO.Path]::GetFullPath($Path) -ne $Path -or $Path -notmatch '^[a-z]:\\') { throw 'UNSAFE' }
    for ($p = $Path; $p; $p = [IO.Path]::GetDirectoryName($p)) {
        if ([IO.File]::Exists($p) -or [IO.Directory]::Exists($p)) {
            if ([IO.File]::GetAttributes($p) -band [IO.FileAttributes]::ReparsePoint) { throw 'UNSAFE' }
        }
    }
}

function Remove-EmptyFolder([string]$Path) {
    Assert-PlainPath $Path
    if ([IO.Directory]::Exists($Path) -and ![IO.Directory]::GetFileSystemEntries($Path).Length) {
        [IO.Directory]::Delete($Path, $false)
    }
}

function Get-OwnedFiles([string]$Config) {
    Assert-PlainPath $Config
    if ([IO.Path]::GetFileName($Config) -ne 'code-musume') { throw 'UNSAFE' }
    if (![IO.Directory]::Exists($Config)) { return }
    foreach ($file in [IO.Directory]::GetFiles($Config)) {
        if ([IO.Path]::GetFileName($file) -match '^(config|banter)\.json$|^config\.invalid-[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}\.json$|^(config|banter)\.[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}\.tmp$') {
            Assert-PlainPath $file
            $file
        }
    }
    $chars = Join-Path $Config 'characters'
    Assert-PlainPath $chars
    if (![IO.Directory]::Exists($chars)) { return }
    foreach ($dir in [IO.Directory]::GetDirectories($chars)) {
        $id = [IO.Path]::GetFileName($dir)
        if ($id -cnotmatch '^import-[a-f0-9]{32}$') { continue }
        $manifest = Join-Path $dir 'musume.json'
        Assert-PlainPath $manifest
        $role = [IO.File]::ReadAllText($manifest) | ConvertFrom-Json
        if ($role.id -cne $id -or !$role.forms) { throw 'UNSAFE' }
        $assets = @('LICENSE','LICENSE.txt','LICENSE.md','ATTRIBUTION.md','musume.original.json','pet.original.json')
        foreach ($form in $role.forms) {
            $names = @($form.image) + @($form.clips.psobject.Properties | ForEach-Object { $_.Value.image })
            foreach ($name in $names) {
                if (!$name) { continue }
                if ($name -isnot [string] -or $name -notmatch '^[^\\/:*?"<>|]+\.(png|webp)$') { throw 'UNSAFE' }
                $assets += $name
            }
        }
        foreach ($file in [IO.Directory]::GetFiles($dir)) {
            if ($assets -contains [IO.Path]::GetFileName($file)) { Assert-PlainPath $file; $file }
        }
        $manifest
    }
}

function Assert-CacheTree([string]$Root) {
    Assert-PlainPath $Root
    if (![IO.Directory]::Exists($Root)) { return }
    foreach ($item in [IO.Directory]::GetFileSystemEntries($Root)) {
        $attr = [IO.File]::GetAttributes($item)
        if ($attr -band [IO.FileAttributes]::ReparsePoint) { throw 'UNSAFE' }
        if ($attr -band [IO.FileAttributes]::Directory) { Assert-CacheTree $item }
    }
}

function Remove-Profile([string]$Config, [string]$Local) {
    Assert-PlainPath $Local
    $web = Join-Path $Local 'dev.code-musume.pet'
    $cache = Join-Path $web 'EBWebView'
    Assert-CacheTree $cache
    $owned = @(Get-OwnedFiles $Config)
    foreach ($file in $owned) {
        Assert-PlainPath $file
        [IO.File]::Delete($file)
        if ([IO.Path]::GetFileName($file) -eq 'musume.json') {
            Remove-EmptyFolder ([IO.Path]::GetDirectoryName($file))
        }
    }
    Remove-EmptyFolder (Join-Path $Config 'characters')
    Remove-EmptyFolder $Config
    # WebView2 may retain a file lock briefly after the host exits.
    for ($n=0; [IO.Directory]::Exists($cache); $n++) {
        Assert-CacheTree $cache
        try { [IO.Directory]::Delete($cache, $true) }
        catch { if ($n -ge 39) { throw }; Start-Sleep -Milliseconds 250 }
    }
    Remove-EmptyFolder $web
    Remove-EmptyFolder (Join-Path $Local 'code-musume\installs')
    Remove-EmptyFolder (Join-Path $Local 'code-musume')
}

function Get-PackageDigest([string]$Path) {
    $sha = [Security.Cryptography.SHA256]::Create()
    try {
        $stream = [IO.File]::OpenRead($Path)
        try { [BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-','') }
        finally { $stream.Dispose() }
    } finally { $sha.Dispose() }
}

function Get-PackageFiles([string]$Exe, $Registration) {
    Assert-PlainPath $Exe
    $dir = [IO.Path]::GetDirectoryName($Exe)
    $cli = Join-Path $dir 'code-musume-hook.exe'
    Assert-PlainPath $cli
    if (![IO.File]::Exists($Exe) -or ![IO.File]::Exists($cli)) { throw 'PACKAGE' }
    if ([IO.Path]::GetFileName($Exe) -eq 'pet.exe') {
        $uninstaller = Join-Path $dir 'uninstall.exe'
        Assert-PlainPath $uninstaller
        if (!$Registration -or $Registration.DisplayName -ne 'code-musume' -or
            $Registration.InstallLocation.Trim('"') -ne $dir -or
            $Registration.UninstallString.Trim('"') -ne $uninstaller -or
            ![IO.File]::Exists($uninstaller)) { throw 'PACKAGE' }
        $uninstaller
        return
    }
    if ([IO.Path]::GetFileName($Exe) -ne 'code-musume.exe') { throw 'PACKAGE' }
    $list = Join-Path $dir 'code-musume.portable.json'
    Assert-PlainPath $list
    $entries = [IO.File]::ReadAllText($list) | ConvertFrom-Json
    $seen = @()
    foreach ($entry in $entries) {
        $name = $entry.file
        if ($name -isnot [string] -or $name -notin @('code-musume.exe','code-musume-hook.exe','README.md','使用说明.md','LICENSE') -or $name -in $seen) { throw 'PACKAGE' }
        $seen += $name
        $file = Join-Path $dir $name
        Assert-PlainPath $file
        if ([IO.File]::Exists($file)) {
            if ((Get-PackageDigest $file) -ne $entry.sha256) { throw 'PACKAGE' }
            $file
        }
    }
    if ('code-musume.exe' -notin $seen -or 'code-musume-hook.exe' -notin $seen) { throw 'PACKAGE' }
    $list
}

function Remove-PortableFiles([string]$Exe) {
    if ([IO.Path]::GetFileName($Exe) -ne 'code-musume.exe') { throw 'PACKAGE' }
    $files = @(Get-PackageFiles $Exe $null)
    foreach ($file in $files) {
        Assert-PlainPath $file
        [IO.File]::Delete($file)
    }
    $dir = [IO.Path]::GetDirectoryName($Exe)
    if ([IO.Path]::GetFileName($dir) -match '^code-musume-[0-9.]+-windows-x64$') { Remove-EmptyFolder $dir }
}

function Start-CodeMusumeRemoval {
    $ErrorActionPreference = 'Stop'
    $reg = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\code-musume'
    try {
        $parent = [Diagnostics.Process]::GetProcessById([int]$env:CODE_MUSUME_PARENT)
        $null = $parent.Handle
        $exe = $parent.MainModule.FileName
        $local = [Environment]::GetFolderPath('LocalApplicationData')
        $roaming = [Environment]::GetFolderPath('ApplicationData')
        if ($env:LOCALAPPDATA -ne $local -or $env:APPDATA -ne $roaming) { throw 'UNSAFE' }
        $config = Join-Path $roaming 'code-musume'
        $runtime = Join-Path $local 'code-musume'
        Assert-PlainPath (Join-Path $runtime 'installs')
        Assert-PlainPath (Join-Path $runtime 'runtime.json')
        Assert-PlainPath (Join-Path $runtime 'runtime.dev.json')
        $dev = Join-Path $runtime 'runtime.dev.json'
        if ([IO.File]::Exists($dev)) {
            $other = [IO.File]::ReadAllText($dev) | ConvertFrom-Json
            if (Get-Process -Id $other.pid -ErrorAction SilentlyContinue) { throw 'BUSY' }
        }
        $package = @(Get-PackageFiles $exe (Get-ItemProperty -LiteralPath $reg -ErrorAction SilentlyContinue))
        $null = Get-OwnedFiles $config
        Assert-CacheTree (Join-Path $local 'dev.code-musume.pet\EBWebView')
    } catch {
        if ($_.Exception.Message -in @('BUSY','UNSAFE')) { [Console]::WriteLine($_.Exception.Message) }
        else { [Console]::WriteLine('PACKAGE') }
        return
    }
    [Console]::WriteLine('READY')
    if ([Console]::ReadLine() -cne 'CONFIRM') { return }
    try {
        if (!$parent.WaitForExit(30000)) { throw 'BUSY' }
        if ([IO.File]::Exists((Join-Path $runtime 'runtime.json'))) { throw 'BUSY' }
        $run = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
        $value = (Get-ItemProperty -LiteralPath $run -Name CodeMusume -ErrorAction SilentlyContinue).CodeMusume
        if ($value -and $value.Trim('"') -eq $exe) { Remove-ItemProperty -LiteralPath $run -Name CodeMusume }
        Remove-Profile $config $local
        if ([IO.Path]::GetFileName($exe) -eq 'pet.exe') {
            $uninstaller = Get-PackageFiles $exe (Get-ItemProperty -LiteralPath $reg)
            if ($uninstaller -ne $package[0]) { throw 'PACKAGE' }
            $process = Start-Process -FilePath $uninstaller -ArgumentList '/S','/MUSUME_PURGE' -WindowStyle Hidden -PassThru -Wait
            if ($process.ExitCode -ne 0 -or (Test-Path -LiteralPath $reg) -or [IO.File]::Exists($exe) -or [IO.File]::Exists($uninstaller)) { throw 'PACKAGE' }
        } else {
            Remove-PortableFiles $exe
        }
    } catch {
        Add-Type -AssemblyName System.Windows.Forms
        [void][Windows.Forms.MessageBox]::Show('卸载未完成，部分数据可能已清理。请退出其他实例，检查文件占用后重试。','代码娘')
    }
}
