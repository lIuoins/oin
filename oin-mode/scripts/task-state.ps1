#requires -Version 7.2
param([Parameter(Mandatory)][ValidateSet('Save','Resume','Check')]$Action,
      [Parameter(Mandatory)][string]$Path,[Parameter(Mandatory)][string]$Task,
      [string]$Record)
$ErrorActionPreference='Stop'
$file=$ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Path)
$save=$Action -eq 'Save'
$data=if ($save) {
    [ordered]@{task=$Task; project=$PWD.Path; utc=[datetime]::UtcNow.ToString('o'); record=($Record | ConvertFrom-Json -AsHashtable)}
} else {
    [IO.File]::ReadAllText($file) | ConvertFrom-Json -AsHashtable
}
if ($data.task -cne $Task -or $data.project -cne $PWD.Path -or !$data.utc) { throw '任务或目录不匹配，或缺少时间' }
foreach ($key in '目标与范围','基线与差异','已验与待验','在途操作','资源','恢复点') {
    $value=$data.record[$key]
    if ($value -isnot [string] -or !$value.Trim()) { throw "缺少交接说明 $key" }
}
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
$json=$data | ConvertTo-Json -Depth 8
if ($save) {
    Assert-OinWritePath $file
    $stream=[IO.File]::Open($file,'CreateNew','Write','None')
    try { $stream.Write([Text.Encoding]::UTF8.GetBytes($json)) } finally { $stream.Dispose() }
} elseif ($Action -eq 'Resume') { $json } else { '结构、目录和任务标识匹配，内容时效待核对' }
