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
    $uninstaller = Join-Path $dir 'uninstall.exe'
    Assert-PlainPath $uninstaller
    if ([IO.Path]::GetFileName($Exe) -ne 'pet.exe' -or !$Registration -or
        $Registration.DisplayName -ne 'code-musume' -or
        $Registration.InstallLocation.Trim('"') -ne $dir -or
        $Registration.UninstallString.Trim('"') -ne $uninstaller -or
        ![IO.File]::Exists($uninstaller)) { throw 'PACKAGE' }
    $uninstaller
}
