# PowerShell 7，按位置接收六个参数，包括以减号开头的文本。
$ErrorActionPreference = 'Stop'
$header = "ts`tphase`tdecision`twhy`tevidence`tresult"
# 保留六个位置参数，避免把以减号开头的字段当作命名参数。
if ($args[0] -eq '-Check') {
    if ($args.Count -lt 2 -or ($args.Count % 2)) { throw '用法：log.ps1 -Check 日志路径 [-First 起始行] [-Last 结束行] [-EvidenceRoot 目录]' }
    $path=$args[1]
    $first=2
    $last=[int]::MaxValue
    $evidenceRoot=$null
    for ($i=2;$i -lt $args.Count;$i+=2) {
        switch ($args[$i]) {
            '-First' { $first=[int]$args[$i+1] }
            '-Last' { $last=[int]$args[$i+1] }
            '-EvidenceRoot' { $evidenceRoot=$args[$i+1] }
            default { throw "未知核查参数 $($args[$i])" }
        }
    }
    $lines=@(Get-Content -LiteralPath $Path)
    if ($lines[0] -cne $header) { throw '表头不符' }
    $end=[math]::Min($Last,$lines.Count)
    if ($First -lt 2 -or $First -gt $end) { throw '没有可检查的记录' }
    $prev=[datetimeoffset]::MinValue
    for ($n=$First;$n -le $end;$n++) {
        $cells=$lines[$n-1].Split("`t")
        if ($cells.Count -ne 6 -or @($cells -match '^\s*$|^\s*[=+@-]').Count) { throw "第 $n 行缺字段或存在公式前缀" }
        $ts=[datetimeoffset]::ParseExact($cells[0],"yyyy-MM-dd'T'HH:mm:ssK",[cultureinfo]::InvariantCulture)
        if ($ts -lt $prev) { Write-Warning "第 $n 行时间倒序" }
        $prev=$ts
        $ref=$cells[4]
        if ($EvidenceRoot -and $ref -match '^[.][\\/]' -and $ref -notmatch '[:]|[\\/]\.\.([\\/]|$)') {
            if (!(Test-Path -LiteralPath (Join-Path $EvidenceRoot $ref) -PathType Leaf)) { Write-Warning "第 $n 行证据文件缺失" }
        }
    }
    "已检查 $First 至 $end 行结构，证据内容需另核实"
    return
}
if ($args.Count -ne 6) { throw '用法：log.ps1 日志路径 阶段 决策 理由 证据 结果' }
$path = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath([string]$args[0])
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
$cells = foreach ($cell in $args[1..5]) {
    $value = [string]$cell -replace '[\t\r\n]', ' '
    if ([string]::IsNullOrWhiteSpace($value)) { throw '日志字段不能为空或全为空白' }
    if ($value -match '^\s*[=+@-]') { $value = "'" + $value }
    $value
}
$ts = [DateTime]::UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", [Globalization.CultureInfo]::InvariantCulture)
Assert-OinWritePath $path
[void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($path))
Assert-OinWritePath $path
$stream = [IO.File]::Open($path, 'Append', 'Write', 'Read')
try {
    $row = (@($ts) + $cells) -join "`t"
    if ($stream.Length -eq 0) { $row = $header + "`n" + $row }
    $bytes = [Text.Encoding]::UTF8.GetBytes($row + "`n")
    $stream.Write($bytes, 0, $bytes.Length)
} finally { $stream.Dispose() }
