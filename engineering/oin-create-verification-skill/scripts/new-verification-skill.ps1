#requires -Version 7.2
[CmdletBinding(DefaultParameterSetName='Draft')]
param(
    [Parameter(Mandatory,Position=0)][ValidatePattern('^[a-z0-9]+(-[a-z0-9]+)*$',Options='None')][string]$App,
    [Parameter(Mandatory,Position=1,ParameterSetName='Draft')][string]$Description,
    [Parameter(Mandatory,Position=2,ParameterSetName='Draft')][string[]]$Features,
    [string]$ProjectRoot=$PWD.Path,
    [Parameter(ParameterSetName='Draft')][switch]$Apply,
    [Parameter(Mandatory,ParameterSetName='Validate')][switch]$Validate,
    [switch]$Json
)
$ErrorActionPreference='Stop'
$PSNativeCommandUseErrorActionPreference=$false
$project=$ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($ProjectRoot)
if (![IO.Directory]::Exists($project)) { throw "项目目录不存在 $project" }
$base=if ((Split-Path -Leaf $project) -eq '.agents') { 'skills' } else { '.agents/skills' }
$name="oin-verify-$App"
if ($name.Length -gt 64) { throw '技能名称过长' }
$path=Join-Path $project $base $name
function Assert-OinDirectory([string]$target) {
    for ($d=[IO.DirectoryInfo]::new($target); $null -ne $d; $d=$d.Parent) {
        if ($d.LinkTarget -or ($d.Exists -and ($d.Attributes -band [IO.FileAttributes]::ReparsePoint))) {
            throw "路径重定向 $d"
        }
        if ([IO.File]::Exists($d.FullName)) { throw "路径不是目录 $d" }
    }
}
Assert-OinDirectory $path
if ($Validate) {
    $dir=Join-Path $path features
    Assert-OinDirectory $dir
    if ([IO.FileInfo]::new((Join-Path $dir README.md)).LinkTarget) { throw '索引不能为链接' }
    $output=& node "$PSScriptRoot/lint-feature-map.mjs" $dir 2>&1
    $code=$LASTEXITCODE
    if ($Json) { @{path=$dir; exitCode=$code; result=($output -join "`n")} | ConvertTo-Json }
    else { $output }
    if ($code) { throw "索引未通过 ($code)" }
    return
}
if (!$Features.Count -or @($Features -match '[\r\n\[\]\\]|^\s*$').Count -or $Description -match '[\r\n]|^\s*$') { throw '检查功能与描述' }
if (Test-Path -LiteralPath $path) { throw "目录已存在 $path" }
$desc=ConvertTo-Json -InputObject $Description -Compress
$files=[ordered]@{
    'agents/openai.yaml'="policy:`n  allow_implicit_invocation: false"
    'SKILL.md'="---`nname: $name`ndescription: $desc`n---`n`n# $App 验证`n`n## 启动`n`n## 诊断`n`n## 操作`n`n## 证据`n`n## 清理`n`n## 辅助脚本`n`n[功能索引](features/README.md)"
}
$index=@("# $App 功能验证索引","","## 功能","")
$i=0
foreach ($title in $Features) {
    $i++
    $file="feature-$i.md"
    $index+="- [$title]($file)"
    $files["features/$file"]="# $title`n`n## 子功能`n`n## 用户入口`n`n## 使用工具名操作`n`n## 注意事项"
}
$files['features/README.md']=$index -join "`n"
if ($Apply) {
    $parent=Split-Path $path
    [void][IO.Directory]::CreateDirectory($parent)
    Assert-OinDirectory $parent
    $stage=Join-Path $parent ('.oin-draft-'+[guid]::NewGuid())
    New-Item -ItemType Directory -Path $stage | Out-Null
    try {
        foreach ($key in $files.Keys) {
            $dest=Join-Path $stage $key
            [void][IO.Directory]::CreateDirectory((Split-Path $dest))
            $body=$files[$key]+"`n"
            [IO.File]::WriteAllBytes($dest,[Text.Encoding]::UTF8.GetBytes($body))
            if ([IO.File]::ReadAllText($dest) -cne $body) { throw "回读失败 $key" }
        }
        Assert-OinDirectory $path
        [IO.Directory]::Move($stage,$path)
    } catch { throw "生成失败，请检查暂存目录 $stage 和目标 $path。$($_.Exception.Message)" }
}
$result=[ordered]@{path=$path; applied=[bool]$Apply; files=@($files.Keys); note='草稿须实测、补全并用 -Validate 检查索引'}
if ($Json) { $result | ConvertTo-Json } else { [pscustomobject]$result }
