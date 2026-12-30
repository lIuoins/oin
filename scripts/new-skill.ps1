#requires -Version 7.2
param([Parameter(Mandatory)][ValidatePattern('^oin-[a-z0-9]+(-[a-z0-9]+)*$',Options='None')][string]$Name,
      [Parameter(Mandatory)][ValidateSet('requirements','engineering','embedded','learning','quality','writing',IgnoreCase=$false)]$Category,
      [Parameter(Mandatory)][string]$Description)
$ErrorActionPreference='Stop'
if ($Name.Length -gt 64 -or $Description -match '[\r\n\[\]|]|^\s*$') { throw '检查名称长度及单行描述' }
function Assert-OinWritePath([string]$Target) {
    $file=[IO.FileInfo]::new($Target)
    if ($file.LinkTarget -or [IO.Directory]::Exists($Target) -or
        ($file.Exists -and ($file.Attributes -band [IO.FileAttributes]::ReparsePoint))) { throw "非普通目标 $Target" }
    for ($dir=$file.Directory; $dir; $dir=$dir.Parent) {
        if ($dir.LinkTarget -or ($dir.Exists -and ($dir.Attributes -band [IO.FileAttributes]::ReparsePoint))) {
            throw "拒绝写入重定向目录 $dir"
        }
    }
}
function Set-OinCheckedText($Relative,$Before,$After) {
    $target=Join-Path $PWD.Path $Relative
    Assert-OinWritePath $target
    $temp=Join-Path (Split-Path $target) ('.oin-'+[guid]::NewGuid()+'.tmp')
    $stream=[IO.File]::Open($temp,'CreateNew','Write','None')
    try {
        try { $stream.Write([Text.Encoding]::UTF8.GetBytes($After)) } finally { $stream.Dispose() }
        Assert-OinWritePath $target
        if ([IO.File]::ReadAllText($target) -cne $Before -or [IO.File]::ReadAllText($temp) -cne $After) {
            throw "文件已变更或临时内容异常 $target"
        }
        [IO.File]::Replace($temp,$target,[NullString]::Value)
        if ([IO.File]::ReadAllText($target) -cne $After) { throw "回读失败 $target" }
    } finally {
        if ([IO.File]::Exists($temp)) { Assert-OinWritePath $temp; [IO.File]::Delete($temp) }
    }
}
Push-Location (Split-Path $PSScriptRoot)
try {
    $mode='oin-mode/SKILL.md'
    foreach ($file in $mode,'README.md',"$Category/$Name/SKILL.md") {
        Assert-OinWritePath (Join-Path $PWD.Path $file)
    }
    $source=Get-Content -Raw $mode
    $readme=Get-Content -Raw README.md
    if ($source.Contains("[$Name ·") -or $Name -eq 'oin-mode' -or (Test-Path "$Category/$Name")) { throw '技能已存在' }
    $newline=if ($source.Contains("`r`n")) { "`r`n" } else { "`n" }
    $lines=$source -split '\r?\n'
    $inside=$false
    $last=-1
    $total=1
    for ($i=0;$i -lt $lines.Count;$i++) {
        if ($lines[$i] -match '^### ') { $inside=$lines[$i].EndsWith("（$Category）") }
        if ($lines[$i] -match '^\d+\. \[oin-') {
            $total++
            if ($inside) { $last=$i }
        }
    }
    if ($last -lt 0) { throw '找不到分组' }
    $lines[$last]+="`n0. [$Name · $Description](../$Category/$Name/SKILL.md)"
    $count=@{n=0}
    $updated=[regex]::Replace(($lines -join "`n"),'(?m)^\d+(?=\. \[oin-)',{param($m) [string](++$count.n)})
    $next=$readme.Replace("$total 个技能","$($total+1) 个技能").Replace("$($total-2) 个专项技能","$($total-1) 个专项技能")
    $dir="$Category/$Name"
    New-Item -ItemType Directory -Path $dir | Out-Null
    New-Item -ItemType Directory -Path "$dir/agents","$dir/scripts","$dir/references" | Out-Null
    $desc=ConvertTo-Json -InputObject $Description -Compress
    "---`nname: $Name`ndescription: $desc`n---`n`n# $Name`n`n$Description" | Set-Content "$dir/SKILL.md"
    "policy:`n  allow_implicit_invocation: false" | Set-Content "$dir/agents/openai.yaml"
    Set-OinCheckedText $mode $source ($updated.Replace("`n",$newline))
    Set-OinCheckedText README.md $readme $next
    node scripts/sync-skill-tables.mjs
    if ($LASTEXITCODE) { throw '索引同步失败，复核已生成内容' }
} finally { Pop-Location }
