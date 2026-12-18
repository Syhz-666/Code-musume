# Only invoked by the packaged application, after download and user confirmation.
function Open-VerifiedUpdate([string]$File, [string]$Version, [string]$Hash) {
    Assert-PlainPath $File
    if ($Version -cnotmatch '^[0-9]+\.[0-9]+\.[0-9]+$' -or
        [IO.Path]::GetFileName($File) -cne "code-musume_$($Version)_x64-setup.exe" -or
        $Hash -notmatch '^[a-f0-9]{64}$') { throw 'PACKAGE' }
    # Keep the same file locked against edits and replacement through launch.
    $stream = [IO.File]::OpenRead($File)
    try {
        if ((Get-PackageDigest $File) -ne $Hash) {throw 'PACKAGE'}
        return $stream
    } catch {
        $stream.Dispose()
        throw
    }
}

function Start-CodeMusumeUpdate {
    $ErrorActionPreference='Stop'
    $file = $env:CODE_MUSUME_UPDATE_FILE
    $version = $env:CODE_MUSUME_UPDATE_VERSION
    try {
        $parent = [Diagnostics.Process]::GetProcessById([int]$env:CODE_MUSUME_PARENT)
        $null = $parent.Handle
        $exe = $parent.MainModule.FileName
        $reg = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\code-musume'
        $null = Get-PackageFiles $exe (Get-ItemProperty -LiteralPath $reg -ErrorAction SilentlyContinue)
        $lock = Open-VerifiedUpdate $file $version $env:CODE_MUSUME_UPDATE_HASH
    } catch {
        [Console]::WriteLine('PACKAGE')
        return
    }
    [Console]::WriteLine('READY')
    try {
        if ([Console]::ReadLine() -cne 'CONFIRM') {return}
        if (!$parent.WaitForExit(30000)) {throw 'BUSY'}
        $null = Get-PackageFiles $exe (Get-ItemProperty -LiteralPath $reg)
        $p = Start-Process -FilePath $file -ArgumentList '/P','/UPDATE','/R' -PassThru
        $p.WaitForExit()
        if ($p.ExitCode -ne 0 -or (Get-ItemProperty -LiteralPath $reg).DisplayVersion -ne $version) {throw 'UPDATE'}
    } catch {
        Add-Type -AssemblyName System.Windows.Forms
        [void][Windows.Forms.MessageBox]::Show('未能完成更新或重启。请检查文件占用和安装目录，必要时从 GitHub 手动安装。','代码娘')
    } finally {
        $lock.Dispose()
        [IO.File]::Delete($file)
        $dir = [IO.Path]::GetDirectoryName($file)
        if (![IO.Directory]::GetFileSystemEntries($dir).Length) {[IO.Directory]::Delete($dir,$false)}
    }
}
