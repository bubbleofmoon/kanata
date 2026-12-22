#requires -Version 7.0
# Run this in a fresh checkout or source archive. No Unity, deploy or global installs.
[CmdletBinding()]
param([switch]$Offline, [switch]$Raw, [switch]$Check, [switch]$SkipInstall)
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
function Invoke-KanataStep([string]$CommandName, [string[]]$Arguments) {
    Write-Host "› $CommandName $($Arguments -join ' ')" -ForegroundColor Cyan
    & $CommandName @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$CommandName failed with exit code $LASTEXITCODE" }
}
if ($Raw -and $Offline) { throw 'Use -Raw to fetch data or -Offline for cached npm dependencies. Do not combine them.' }
Push-Location -LiteralPath $root
$wasPreview = $env:KANATA_GEODATA_PREVIEW
try {
    if (-not $SkipInstall) {
        foreach ($pkg in @('examples/sakura','examples/character-style','production','generation')) {
            $installArgs = @('--prefix', $pkg, 'ci','--no-audit','--no-fund')
            if ($Offline) { $installArgs += '--offline' }
            Invoke-KanataStep 'npm' $installArgs
        }
    }
    foreach ($pkg in @('examples/sakura','examples/character-style','production','generation','lab/actors','lab/story')) {
        Invoke-KanataStep 'npm' @('--prefix', $pkg, 'run','build')
    }
    Invoke-KanataStep 'npm' @('--prefix','generation','run','build:variants')
    $env:KANATA_GEODATA_PREVIEW = '1'
    Invoke-KanataStep 'npm' @('--prefix','lab/geodata','test')
    if ($Raw) {
        Invoke-KanataStep 'python' @('-X','utf8','production/tools/fetch-area.py','--ortho')
        Invoke-KanataStep 'python' @('-X','utf8','production/source-audit/run_all.py')
    }
    Invoke-KanataStep 'node' @('tools/preview/build.mjs')
    Invoke-KanataStep 'node' @('tools/preview/review.mjs')
    if ($Check) {
        Invoke-KanataStep 'node' @('tools/preview/check.mjs')
        Invoke-KanataStep 'node' @('tools/preview/check-kit.mjs')
        Invoke-KanataStep 'node' @('tools/preview/check-review.mjs')
    }
    Write-Host (Join-Path $root 'dist/彼方-试制/开始.html') -ForegroundColor Green
} finally {
    $env:KANATA_GEODATA_PREVIEW = $wasPreview
    Pop-Location
}
