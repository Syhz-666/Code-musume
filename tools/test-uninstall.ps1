# Node and Windows PowerShell can resolve TEMP and TMP differently. Both
# derive the allowed parent from this checkout, never from a caller-supplied base.
$ErrorActionPreference = 'Stop'
$root = $env:MUSUME_FIXTURE
$base = Join-Path (Split-Path -Parent $PSScriptRoot) '.test-artifacts'
if (!$root) { throw 'fixture=missing-path' }
if (![string]::Equals([IO.Path]::GetDirectoryName($root), $base, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'fixture=wrong-parent expected=repo/.test-artifacts'
}
if ([IO.Path]::GetFileName($root) -cnotmatch '^code-musume-uninstall-[A-Za-z0-9_-]{6}\z') {
    throw 'fixture=invalid-name expected=code-musume-uninstall-XXXXXX'
}
try { Assert-PlainPath $root } catch { throw 'fixture=unsafe-path check=canonical-path-and-reparse-points' }
if (![IO.Directory]::Exists($root)) { throw 'fixture=directory-missing' }
$count = [IO.Directory]::GetFileSystemEntries($root).Length
if ($count -ne 0) { throw "fixture=not-empty entries=$count" }
Write-Output '[uninstall-test] fixture=ready parent=repo/.test-artifacts entries=0'
function Put-Fixture([string]$Path,[string]$Value='sample') {
    if (![IO.Path]::GetFullPath($Path).StartsWith($root+'\')) { throw 'Out of fixture' }
    [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($Path))
    [IO.File]::WriteAllText($Path, $Value)
}
function Check-Fixture($Condition, $Label) { if (!$Condition) { throw $Label } }
function Expect-Block([scriptblock]$Action) {
    try { & $Action | Out-Null } catch { return }
    throw 'Unsafe target accepted'
}
$local = Join-Path $root 'Local'
$config = Join-Path $root 'Roaming\code-musume'
$cache = Join-Path $local 'dev.code-musume.pet\EBWebView'
$outside = Join-Path $root 'personal'
$source = Join-Path $outside 'sheet.png'
$backup = Join-Path $config 'config.invalid-00112233-4455-6677-8899-aabbccddeeff.json'
$private = Join-Path $config 'notes.md'
$dev = Join-Path $local 'code-musume\installs\codex-dev-unchanged.json'
$extra = Join-Path $local 'dev.code-musume.pet\other.txt'
$id = 'import-00112233445566778899aabbccddeeff'
$role = Join-Path $config "characters\$id"
$meta = Join-Path $role 'musume.json'
$custom = Join-Path $config 'characters\custom\musume.json'
$settings = Join-Path $config 'config.json'
$banter = Join-Path $config 'banter.json'
$updates = Join-Path $config 'updates.json'
$guide = Join-Path $config 'onboarding.json'
$otherGuide = Join-Path $config 'onboarding.notes.json'
Put-Fixture $guide
Put-Fixture $otherGuide
Put-Fixture $updates
foreach ($item in @($source,$settings,$banter,$dev,$private,$backup,$extra,$custom,"$cache\Default\Cache\data","$role\sheet.png","$role\page.webp","$role\LICENSE","$role\pet.original.json")) { Put-Fixture $item }
Put-Fixture $meta (@{id=$id;forms=@(@{image='..\sheet.png'})} | ConvertTo-Json -Depth 8)
Expect-Block { Remove-Profile $config $local }
Check-Fixture ([IO.File]::Exists($settings)) 'failed preflight touched settings'
Put-Fixture $meta (@{id=$id;forms=@(@{image='sheet.png';clips=@{idle=@{image='page.webp'}}})} | ConvertTo-Json -Depth 8)
$junction=Join-Path $cache 'redirect'
try {
    New-Item -ItemType Junction -Path $junction -Target $outside | Out-Null
    Expect-Block { Remove-Profile $config $local }
    Check-Fixture ([IO.File]::Exists($settings) -and [IO.File]::Exists($source)) 'junction escaped'
} finally {
    if ([IO.Directory]::Exists($junction)) { [IO.Directory]::Delete($junction,$false) }
}
Remove-Profile $config $local
Remove-Profile $config $local
foreach ($item in @($role,$cache,$settings,$backup,$banter,$updates,$guide)) {
    Check-Fixture (!(Test-Path -LiteralPath $item)) "leftover $item"
}
foreach ($item in @($source,$private,$dev,$extra,$custom,$otherGuide)) {
    Check-Fixture ([IO.File]::ReadAllText($item) -eq 'sample') "foreign data lost $item"
}
$dir=Join-Path $root 'Shared [x64] & files'
$exe=Join-Path $dir 'code-musume.exe'
$cli=Join-Path $dir 'code-musume-hook.exe'
Put-Fixture $exe
$pet = Join-Path $dir 'pet.exe'
$uninstaller = Join-Path $dir 'uninstall.exe'
foreach ($item in @($pet,$cli,$uninstaller)) { Put-Fixture $item }
$registration = @{DisplayName='code-musume'; InstallLocation=$dir; UninstallString='"'+$uninstaller+'"'}
Check-Fixture ((Get-PackageFiles $pet $registration) -eq $uninstaller) 'registered package not found'
$registration.UninstallString = $source
Expect-Block { Get-PackageFiles $pet $registration }
Expect-Block { Get-PackageFiles $pet $null }
Expect-Block { Get-PackageFiles $exe $null }
Check-Fixture ([IO.File]::Exists($exe) -and [IO.File]::Exists($source)) 'foreign files removed'
$setup=Join-Path $dir 'code-musume_1.2.3_x64-setup.exe'
Put-Fixture $setup 'fixture only'
$hash=Get-PackageDigest $setup
Expect-Block { Open-VerifiedUpdate $setup '1.2.4' $hash }
Expect-Block { Open-VerifiedUpdate $setup '1.2.3' ('0'*64) }
Expect-Block { Open-VerifiedUpdate $exe '1.2.3' (Get-PackageDigest $exe) }
$lock=Open-VerifiedUpdate $setup '1.2.3' $hash
try {
    Expect-Block { Put-Fixture $setup 'tampered' }
    Check-Fixture ((Get-PackageDigest $setup) -eq $hash) 'verified setup was modified'
} finally { $lock.Dispose() }
Put-Fixture $setup 'tampered'
Expect-Block { Open-VerifiedUpdate $setup '1.2.3' $hash }
Write-Output 'PASS isolated update checks'
Write-Output 'PASS isolated removal'
