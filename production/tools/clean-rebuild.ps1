param(
  [switch]$KeepCopies
)
# 干净副本离线重建：复制 production 源与根许可文本到 .scratch/clean-a/b，
# 用锁文件离线安装依赖并构建两次/两份，比较全部制品摘要。
$ErrorActionPreference = "Stop"
$toolsDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$prodRoot = Split-Path -Parent $toolsDir
$repoRoot = Split-Path -Parent $prodRoot
$scratch = Join-Path $prodRoot (".scratch/rebuild-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Force -Path $scratch | Out-Null
$evidenceDir = Join-Path $repoRoot "docs\evidence\production"
New-Item -ItemType Directory -Force -Path $evidenceDir | Out-Null
$results = @()
$startedAll = Get-Date

function Copy-CleanTree([string]$dest) {
  if (Test-Path -LiteralPath $dest) { throw "复建目录已存在，保留当前内容" }
  $prodDest = Join-Path $dest "production"
  New-Item -ItemType Directory -Force -Path $prodDest | Out-Null
  foreach ($item in @("src", "tools", "inputs")) {
    Copy-Item -Recurse -Force (Join-Path $prodRoot $item) (Join-Path $prodDest $item)
  }
  foreach ($file in @("package.json", "package-lock.json")) {
    Copy-Item -Force (Join-Path $prodRoot $file) (Join-Path $prodDest $file)
  }
  Copy-Item -Force (Join-Path $repoRoot "LICENSE") (Join-Path $dest "LICENSE")
  Copy-Item -Force (Join-Path $repoRoot "NOTICE") (Join-Path $dest "NOTICE")
}

function Get-Hashes([string]$distDir) {
  $map = [ordered]@{}
  foreach ($name in @("Kanata-Production.html", "model.json", "LICENSES.txt", "build-manifest.json")) {
    $p = Join-Path $distDir $name
    if (Test-Path $p) {
      $map[$name] = (Get-FileHash -Algorithm SHA256 -Path $p).Hash.ToLowerInvariant()
    } else {
      $map[$name] = $null
    }
  }
  return $map
}

foreach ($name in @("clean-a", "clean-b")) {
  $dest = Join-Path $scratch $name
  $prodCopy = Join-Path $dest "production"
  Copy-CleanTree $dest
  $t0 = Get-Date
  $npmLog = Join-Path $scratch "$name-npm.log"
  & npm ci --offline --no-audit --no-fund --ignore-scripts --prefix $prodCopy *> $npmLog
  $npmExit = $LASTEXITCODE
  if ($npmExit -ne 0) {
    $results += [ordered]@{ name = $name; step = "npm-ci"; exitCode = $npmExit; log = $npmLog; error = (Get-Content $npmLog -Raw) }
    continue
  }
  $buildLog = Join-Path $scratch "$name-build.log"
  & pwsh -NoProfile -File (Join-Path $prodCopy "tools\build.ps1") *> $buildLog
  $buildExit = $LASTEXITCODE
  if ($buildExit -ne 0) {
    $results += [ordered]@{ name = $name; step = "build"; exitCode = $buildExit; log = $buildLog; error = (Get-Content $buildLog -Raw) }
    continue
  }
  $hashes1 = Get-Hashes (Join-Path $prodCopy "dist")
  $second = $null
  if ($name -eq "clean-a") {
    & pwsh -NoProfile -File (Join-Path $prodCopy "tools\build.ps1") *> (Join-Path $scratch "$name-build-second.log")
    $secondExit = $LASTEXITCODE
    $hashes2 = Get-Hashes (Join-Path $prodCopy "dist")
    $second = [ordered]@{
      exitCode = $secondExit
      hashes = $hashes2
      identical = (($hashes1["Kanata-Production.html"] -eq $hashes2["Kanata-Production.html"]) -and ($hashes1["model.json"] -eq $hashes2["model.json"]) -and ($hashes1["LICENSES.txt"] -eq $hashes2["LICENSES.txt"]) -and ($hashes1["build-manifest.json"] -eq $hashes2["build-manifest.json"]))
    }
  }
  $results += [ordered]@{
    name = $name
    path = $dest.Substring($repoRoot.Length + 1)
    npmExitCode = $npmExit
    buildExitCode = $buildExit
    durationSeconds = [math]::Round(((Get-Date) - $t0).TotalSeconds, 2)
    hashes = $hashes1
    secondBuild = $second
    npmLog = $npmLog.Substring($repoRoot.Length + 1)
    buildLog = $buildLog.Substring($repoRoot.Length + 1)
  }
}

$a = $results | Where-Object { $_.name -eq "clean-a" }
$b = $results | Where-Object { $_.name -eq "clean-b" }
$equal = $false
if ($a -and $b -and $a.hashes -and $b.hashes) {
  $equal = $true
  foreach ($k in @("Kanata-Production.html", "model.json", "LICENSES.txt", "build-manifest.json")) {
    if ($a.hashes[$k] -ne $b.hashes[$k]) { $equal = $false }
  }
}
$report = [ordered]@{
  tool = "clean-rebuild"
  generatedAtUtc = (Get-Date).ToUniversalTime().ToString("o")
  repoRoot = "."
  note = "离线复建使用 npm ci --ignore-scripts 和原生 esbuild CLI。普通开发可用 npm ci 和 node tools/build.mjs。"
  commands = @(
    "Copy production/{src,tools,inputs,package.json,package-lock.json} + LICENSE/NOTICE to clean dir",
    "npm ci --offline --no-audit --no-fund --ignore-scripts --prefix <clean>/production",
    "pwsh -NoProfile -File <clean>/production/tools/build.ps1"
  )
  node = (& node --version)
  npm = (& npm --version)
  lockSha256 = (Get-FileHash -Algorithm SHA256 -Path (Join-Path $prodRoot "package-lock.json")).Hash.ToLowerInvariant()
  inputHashes = [ordered]@{
    "kamakura.json" = (Get-FileHash -Algorithm SHA256 -Path (Join-Path $prodRoot "inputs\snapshot\kamakura.json")).Hash.ToLowerInvariant()
    "plateau.json" = (Get-FileHash -Algorithm SHA256 -Path (Join-Path $prodRoot "inputs\snapshot\plateau.json")).Hash.ToLowerInvariant()
    "terrain.json" = (Get-FileHash -Algorithm SHA256 -Path (Join-Path $prodRoot "inputs\snapshot\terrain.json")).Hash.ToLowerInvariant()
    "earth.webp" = (Get-FileHash -Algorithm SHA256 -Path (Join-Path $prodRoot "inputs\assets\earth.webp")).Hash.ToLowerInvariant()
  }
  runs = $results
  identicalAcrossCleanCopies = $equal
  secondBuildIdentical = ($a.secondBuild.identical -eq $true)
  elapsedSeconds = [math]::Round(((Get-Date) - $startedAll).TotalSeconds, 2)
  noteCleanup = "clean-a/b 保留在 .scratch 供复查；如不需可手动删除"
}
$json = $report | ConvertTo-Json -Depth 12
Set-Content -Path (Join-Path $evidenceDir "k7c-clean-rebuild.json") -Value $json -Encoding UTF8
Set-Content -Path (Join-Path $evidenceDir "k12a-clean-rebuild.json") -Value $json -Encoding UTF8
Write-Output $json
if (-not ($equal -and $a.secondBuild.identical -eq $true)) { exit 2 }
