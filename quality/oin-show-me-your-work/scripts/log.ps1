# PowerShell 7，按位置接收六个参数，包括以减号开头的文本。
$ErrorActionPreference = 'Stop'
if ($args.Count -ne 6) { throw '用法：log.ps1 日志路径 阶段 决策 理由 证据 结果' }
$path = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath([string]$args[0])
[void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($path))
$cells = foreach ($cell in $args[1..5]) {
    $value = [string]$cell -replace '[\t\r\n]', ' '
    if ($value -match '^\s*[=+@-]') { $value = "'" + $value }
    $value
}
$header = "ts`tphase`tdecision`twhy`tevidence`tresult"
$ts = [DateTime]::UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", [Globalization.CultureInfo]::InvariantCulture)
$stream = [IO.File]::Open($path, 'Append', 'Write', 'Read')
try {
    $row = (@($ts) + $cells) -join "`t"
    if ($stream.Length -eq 0) { $row = $header + "`n" + $row }
    $bytes = [Text.Encoding]::UTF8.GetBytes($row + "`n")
    $stream.Write($bytes, 0, $bytes.Length)
} finally { $stream.Dispose() }
