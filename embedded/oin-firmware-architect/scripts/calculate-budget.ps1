#requires -Version 7.2
# 同一工况下每条路径一行，未涉及的资源显式填 0。
param([Parameter(Mandatory)][string]$Csv)
$ErrorActionPreference='Stop'
$cpu=$ram=$bps=0.0
$rows=@(Import-Csv -LiteralPath $Csv)
if (!$rows.Count) { throw '缺少预算' }
foreach ($row in $rows) {
    foreach ($field in 'periodUs','runtimeUs','blockBytes','alignment','count','payloadBytes','overheadBytes','framesPerSec') {
        if ($row.$field -notmatch '^\d+(\.\d+)?$') { throw "字段错误 $field" }
        $row.$field=[decimal]$row.$field
    }
    foreach ($field in 'blockBytes','alignment','count','payloadBytes','overheadBytes') {
        if ($row.$field % 1) { throw "应为整数 $field" }
    }
    if (!$row.periodUs -or !$row.alignment) { throw '周期和对齐必须大于零' }
    $cpu+=100*$row.runtimeUs/$row.periodUs
    $ram+=[math]::Ceiling($row.blockBytes/$row.alignment)*$row.alignment*$row.count
    $bps+=8*($row.payloadBytes+$row.overheadBytes)*$row.framesPerSec
}
[pscustomobject]@{averageCpuPercent=$cpu; poolBytes=$ram; bitsPerSecond=$bps}
