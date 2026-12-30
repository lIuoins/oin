#requires -Version 7.2
# 每行一个完成事件，同一时钟，已消除回绕。
param([Parameter(Mandatory)][string]$Csv)
$ErrorActionPreference='Stop'
$rows=@(Import-Csv -LiteralPath $Csv)
if (!$rows.Count) { throw '缺少事件' }
foreach ($row in $rows) {
    if (!$row.task.Trim()) { throw '缺少任务' }
    $last=-1
    foreach ($key in 'arrival','enqueue','dequeue','start','finish') {
        if ($row.$key -notmatch '^\d+$' -or [long]$row.$key -lt $last) { throw "检查时间顺序 $key" }
        $last=$row.$key=[long]$row.$key
    }
    foreach ($key in 'deadline','stackFree','queueDepth') {
        if ($row.$key -notmatch '^\d+$') { throw "缺少非负整数 $key" }
        $row.$key=[long]$row.$key
    }
}
foreach ($group in ($rows | Group-Object task -CaseSensitive)) {
    $g=$group.Group
    $latency=$g | ForEach-Object { $_.finish-$_.arrival } | Measure-Object -Maximum -Minimum
    [pscustomobject]@{
        task=$group.Name; samples=$group.Count; maxLatency=$latency.Maximum
        latencyRange=$latency.Maximum-$latency.Minimum
        maxQueueTime=($g | ForEach-Object { $_.dequeue-$_.enqueue } | Measure-Object -Maximum).Maximum
        maxDispatch=($g | ForEach-Object { $_.start-$_.dequeue } | Measure-Object -Maximum).Maximum
        maxElapsed=($g | ForEach-Object { $_.finish-$_.start } | Measure-Object -Maximum).Maximum
        minStackFree=($g | Measure-Object stackFree -Minimum).Minimum
        maxQueueDepth=($g | Measure-Object queueDepth -Maximum).Maximum
        missed=@($g | Where-Object { $_.finish-$_.arrival -gt $_.deadline }).Count
    }
}
