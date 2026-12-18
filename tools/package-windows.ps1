param([switch]$SkipBuild)
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
Push-Location $repo
try {
    if (-not $SkipBuild) {
        & cargo build --locked --release -p code-musume-hook
        if ($LASTEXITCODE -ne 0) { throw 'CLI release build failed' }
        & pnpm --filter @code-musume/pet tauri build --config src-tauri/tauri.release.conf.json
        if ($LASTEXITCODE -ne 0) { throw 'Tauri release build failed' }
    }
    $version = (Get-Content -LiteralPath 'apps/pet/src-tauri/tauri.conf.json' -Encoding UTF8 -Raw | ConvertFrom-Json).version
    $revision = (& git rev-parse --short HEAD)
    if ($LASTEXITCODE -ne 0 -or -not $revision) { throw 'Cannot read the source revision' }
    # One directory per version and commit, so older packages are never picked up or hashed.
    $output = Join-Path $repo ('artifacts/' + $version + '-' + $revision.Trim())
    $built = Join-Path $repo ('target/release/bundle/nsis/code-musume_' + $version + '_x64-setup.exe')
    if (-not (Test-Path -LiteralPath $built -PathType Leaf)) { throw ('Installer not found: ' + $built) }
    New-Item -ItemType Directory -Path $output -Force | Out-Null
    $setup = Join-Path $output (Split-Path -Leaf $built)
    Copy-Item -LiteralPath $built -Destination $setup -Force
    . ([scriptblock]::Create([IO.File]::ReadAllText((Join-Path $repo 'apps/pet/src-tauri/windows/package.ps1'))))
    $digest = (Get-PackageDigest $setup).ToLowerInvariant()
    # Preserve the JSON array contract, even for a single release file.
    $hashes = @([pscustomobject]@{file=(Split-Path -Leaf $setup);sha256=$digest})
    ConvertTo-Json -InputObject $hashes | Set-Content -LiteralPath (Join-Path $output 'checksums.json') -Encoding UTF8
    Write-Output ('Packages: ' + $output)
    Write-Output ('SETUP=' + $setup)
} finally { Pop-Location }
