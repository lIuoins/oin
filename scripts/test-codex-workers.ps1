# 在隔离副本中验证真实管理入口，不触碰用户角色。
$ErrorActionPreference='Stop'
$source=Split-Path $PSScriptRoot
$root=Join-Path ([IO.Path]::GetTempPath()) ('oin-test-'+[guid]::NewGuid().ToString('N'))
$oldHome=$env:CODEX_HOME
$catalog='[{"id":"sample","efforts":["low","high"]}]'
$entry="$root/oin-setup/scripts/manage-workers.mjs"
function Invoke-OinCase([string[]]$Params,[int]$ExitCode=0) {
    $raw=$catalog | node $entry @Params --json
    if ($LASTEXITCODE -ne $ExitCode) { throw "$Params -> $raw" }
    $raw | ConvertFrom-Json
}
function Apply-OinCase([string[]]$Params) {
    $preview=Invoke-OinCase $Params
    $result=Invoke-OinCase ($Params+@('--apply','--expect',$preview.state))
    if (!$result.applied) { throw "No change: $Params" }
}
New-Item -ItemType Directory -Path $root | Out-Null
try {
    $env:CODEX_HOME="$root/home"
    New-Item -ItemType Directory -Path "$root/oin-setup","$root/oin-mode/references","$root/home/agents" | Out-Null
    Copy-Item -LiteralPath "$source/oin-setup/scripts" -Destination "$root/oin-setup" -Recurse
    Copy-Item -LiteralPath "$source/oin-mode/SKILL.md" -Destination "$root/oin-mode"
    Copy-Item -LiteralPath "$source/oin-mode/references/delegation.md" -Destination "$root/oin-mode/references"
    $target="$root/home/agents/fixture-test.toml"
    $other="$root/home/agents/other.toml"
    [IO.File]::WriteAllText($other,'name = "other"')
    $id=@('--id','fixture-test')
    $native=$id+@('--codex')
    Apply-OinCase (@('add')+$native+@('--name','Test','--scope','Read','--trigger','Test','--skills','none'))
    if ((Get-Content -Raw $target).Contains('nickname_candidates')) { throw 'Nickname leaked to another role' }
    # 隔离副本可能已有实习生登记，清除该行后按新增流程测试。
    $registry="$root/oin-mode/references/delegation.md"
    $clean=[regex]::Replace([IO.File]::ReadAllText($registry),'(?m)^\| `intern` \|[^\n]*\n','')
    [IO.File]::WriteAllText($registry,$clean,[Text.UTF8Encoding]::new($false))
    $intern=@('--id','intern','--codex')
    Apply-OinCase (@('add')+$intern+@('--name','实习生','--scope','Read','--trigger','Test','--skills','none'))
    $internFile="$root/home/agents/intern.toml"
    $expected='nickname_candidates = ["Intern"]'
    if ((Get-Content -Encoding UTF8 $internFile) -cnotcontains $expected) { throw 'Missing Intern nickname' }
    Apply-OinCase (@('set')+$intern+@('--model','sample','--effort','low','--models','-'))
    Apply-OinCase (@('reset')+$intern)
    if ((Get-Content -Encoding UTF8 $internFile) -cnotcontains $expected) { throw 'Reset lost nickname' }
    Remove-Item -LiteralPath "$root/oin-mode/workers/intern.md"
    Apply-OinCase (@('remove')+$intern)
    if (Test-Path -LiteralPath $internFile) { throw 'Removal without contract' }
    'PASS: Intern nickname, reset and role isolation'
    $set=@('set')+$native+@('--model','sample','--effort','low','--models','-')
    $stale=Invoke-OinCase $set
    Apply-OinCase $set
    $null=Invoke-OinCase ($set+@('--apply','--expect',$stale.state)) 2
    if ((Invoke-OinCase $set).changes.Count) { throw 'Not idempotent' }
    if ((Get-Content -Raw $target) -notmatch 'model_reasoning_effort = "low"') { throw 'Missing effort' }
    Apply-OinCase (@('reset')+$native+@('--field','reasoning_effort','--models','-'))
    if ((Get-Content -Raw $target) -match 'model_reasoning_effort') { throw 'Partial reset' }
    Apply-OinCase (@('reset')+$native)
    if ((Get-Content -Raw $target) -match 'model =') { throw 'Reset' }
    Apply-OinCase (@('set')+$id+@('--model','sample','--models','-'))
    if ((Get-Content -Raw $target) -match 'model =') { throw 'Generic mode changed native role' }
    $remove=@('remove')+$native
    $outdated=(Invoke-OinCase $remove).nativeBefore.status
    Apply-OinCase (@('sync')+$native+@('--models','-'))
    $original=[IO.File]::ReadAllText($target)
    if (!$original.Contains('model = "sample"')) { throw 'Sync' }
    $current=(Invoke-OinCase $remove).nativeBefore.status
    Remove-Item -LiteralPath $target
    $missing=(Invoke-OinCase $remove).nativeBefore.status
    if ($current -cne 'current' -or $missing -cne 'missing' -or $outdated -cne 'outdated') {
        throw "Remove preview: current=$current missing=$missing outdated=$outdated"
    }
    'PASS: remove preview current, missing, outdated and removal without contract'
    [IO.File]::WriteAllText($target,$original+'# external')
    $null=Invoke-OinCase (@('remove')+$native) 2
    [IO.File]::WriteAllText($target,'name = "fixture-test"')
    $null=Invoke-OinCase $set 2
    [IO.File]::WriteAllText($target,$original)
    Apply-OinCase (@('remove')+$native)
    if ((Test-Path $target) -or [IO.File]::ReadAllText($other) -ne 'name = "other"') { throw 'Removal scope' }
    'PASS: add, set, stale preview, idempotence, partial/full reset, generic isolation, sync, conflict, remove'
} finally {
    $env:CODEX_HOME=$oldHome
    if ((Resolve-Path -LiteralPath $root).Path -eq [IO.Path]::GetFullPath($root) -and
        (Split-Path $root -Leaf) -match '^oin-test-[a-f0-9]{32}$') {
        Remove-Item -LiteralPath $root -Recurse -Force
    }
}
