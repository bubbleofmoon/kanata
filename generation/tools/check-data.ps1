$ErrorActionPreference='Stop'
# .NET-only regression of map readers and geometry, not a Unity editor or GLB test.
$unityRoot=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../unity/KanataGenerator'))
$src=Join-Path $unityRoot 'Assets/Scripts/Runtime'
$probe=Join-Path $PSScriptRoot '../.scratch/checkcs'
New-Item -ItemType Directory -Path $probe -Force | Out-Null
$group=@()
foreach($name in @('MapReaders','MapData','Geometry','FacadeBuilder','MiniJson','SceneBuilder','StyleTemplate')) {
 $file=Join-Path $src "$name.cs"
 $s=Get-Content -LiteralPath $file -Raw -Encoding utf8
 if ($name -eq 'SceneBuilder') { $s=$s.Substring(0,$s.IndexOf('static Mesh ToUnityMesh'))+"} }" }
 if ($name -eq 'StyleTemplate') { $s=$s.Substring(0,$s.IndexOf('public static Color HexColor'))+"} }" }
 $out=Join-Path $probe "$name.cs";[IO.File]::WriteAllText($out,$s)
 $group+=$out
}
$group+=(Join-Path $PSScriptRoot 'math-probe/vector.cs')
try { Add-Type -Path $group -IgnoreWarnings -WarningAction SilentlyContinue }
catch { Write-Host $_.Exception.Message;exit 1 }
$inputRoot=Join-Path $unityRoot 'Assets/StreamingAssets/inputs'
$manifest=Get-Content -Encoding UTF8 -Raw (Join-Path $inputRoot 'input-manifest.json') | ConvertFrom-Json
$tpl=[Kanata.Generator.StyleTemplateData]::Load((Join-Path $inputRoot 'config/toon.json'))
foreach($map in @('kamakura','drawn')){
 if($map -eq 'kamakura') { $m=[Kanata.Generator.MapReaders]::ReadKamakura($inputRoot,$true) }
 else { $file=Join-Path $inputRoot 'drawn-map.json';$sha=$manifest.files.'drawn-map.json'.sha256; if(!$sha){throw 'missing authoring input digest'}; $m=[Kanata.Generator.MapReaders]::ReadTiled($file,$true,$sha) }
 $m.Diagnostics | Group-Object -Property Code,Severity | Select-Object -First 6 Count,Name
 if($m.HasErrors) { $m.Diagnostics | Where-Object Severity -eq 'error' | Format-List; throw "input failed: $map" }
 $result=[Kanata.Generator.SceneBuilder]::Build($m,$null,20261220)
 if ($map -eq 'kamakura' -and ($m.Buildings.Count -ne 71 -or $m.Viewpoints.Count -ne 5 -or [Math]::Abs($m.Route.Length-92.545606) -gt .01)){throw 'Kamakura geometry mismatch'}
 if ($map -eq 'drawn' -and ($m.Buildings.Count -ne 6 -or $m.Viewpoints.Count -ne 4 -or $m.Route.Length -le 200)){throw 'Drawn fixture geometry mismatch'}
 if ($result.Objects.Count -lt $m.Buildings.Count) {throw 'Missing scene objects'}
 $desc=[Kanata.Generator.SceneBuilder]::ToSceneDescription($result,$tpl)
 $raw=[Kanata.Generator.MiniJson]::Dump($desc,$false)
 [IO.File]::WriteAllText((Join-Path $probe "$map.json"),$raw)
 Write-Output "$map len=$($m.Route.Length) buildings=$($m.Buildings.Count) objects=$($result.Objects.Count) views=$($m.Viewpoints.Count) json=$($raw.Length)"
}
$src=Join-Path $inputRoot "config/corrections"
foreach($name in @('kamakura.b3b.json','kamakura.b5b.json')){
 $file=Get-Item -LiteralPath (Join-Path $src $name)
 $root=[Kanata.Generator.MiniJson]::Parse([IO.File]::ReadAllText($file.FullName))
 $corrections=[System.Collections.Generic.List[System.Collections.Generic.Dictionary[string,object]]]::new()
 foreach($c in $root['corrections']) {$corrections.Add($c)}
 $map=[Kanata.Generator.MapReaders]::ReadKamakura($inputRoot,$true)
 $rebuilt=[Kanata.Generator.SceneBuilder]::Build($map,$corrections,20261220)
 Write-Output "$($file.Name): applied=$($rebuilt.CorrectionsApplied.Count) invalid=$($rebuilt.InvalidCorrections.Count)"
 if ($rebuilt.InvalidCorrections.Count -gt 0 -or $rebuilt.CorrectionsApplied.Count -ne 1){ throw 'Expected exactly one face edit' }
 foreach($co in $rebuilt.InvalidCorrections) {Write-Output ([Kanata.Generator.MiniJson]::Dump($co,$false))}
}
