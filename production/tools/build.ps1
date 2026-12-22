param(
  [string]$OutDir = "",
  [string]$InputDir = "",
  [string]$Overrides = "",
  [string]$SceneRules = "",
  [switch]$AllowHashMismatch
)
# 受限 Windows 沙箱下 Node 不能启动 esbuild 服务子进程；先用原生 esbuild CLI 打包，
# 再让 build.mjs 完成输入校验、模型生成、内联与清单。普通环境可直接 node tools/build.mjs。
$ErrorActionPreference = "Stop"
$toolsDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$prodRoot = Split-Path -Parent $toolsDir
$repoRoot = Split-Path -Parent $prodRoot
$esbuild = Join-Path $prodRoot "node_modules\@esbuild\win32-x64\esbuild.exe"
$bundle = Join-Path $prodRoot ".scratch\bundle.js"
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $bundle) | Out-Null
& $esbuild (Join-Path $prodRoot "src\main.js") --bundle --format=iife --target=es2020 --minify --charset=utf8 --legal-comments=none --log-level=warning --outfile=$bundle
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
$nodeArgs = @((Join-Path $toolsDir "build.mjs"))
if ($OutDir) { $nodeArgs += @("--out-dir", $OutDir) }
if ($InputDir) { $nodeArgs += @("--input", $InputDir) }
if ($Overrides) { $nodeArgs += @("--overrides", $Overrides) }
if ($SceneRules) { $nodeArgs += @("--scene-rules", $SceneRules) }
if ($AllowHashMismatch) { $nodeArgs += "--allow-hash-mismatch" }
$env:KANATA_PREBUILT_BUNDLE = $bundle
try {
  & node @nodeArgs
  exit $LASTEXITCODE
} finally {
  Remove-Item Env:KANATA_PREBUILT_BUNDLE -ErrorAction SilentlyContinue
}
