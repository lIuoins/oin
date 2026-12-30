#requires -Version 7.2
param([string[]]$Files,[string[]]$Tools)
$ErrorActionPreference='Stop'
$PSNativeCommandUseErrorActionPreference=$false
$report=[ordered]@{path=$PWD.Path; git=$null; files=@(); tools=@()}
if (Get-Command git -CommandType Application -ErrorAction Ignore) {
    $status=@(& git --no-optional-locks -c core.quotePath=false status --porcelain=v2 --branch --untracked-files=all -- . 2>$null)
    if (!$LASTEXITCODE) {
        $report.git=@{root=(& git rev-parse --show-toplevel); status=$status}
    }
}
foreach ($file in $Files) {
    $hash=if (Test-Path -LiteralPath $file -PathType Leaf) { (Get-FileHash -LiteralPath $file).Hash }
    $report.files+=@{path=$file; sha256=$hash}
}
foreach ($tool in $Tools) {
    $cmd=Get-Command -Name $tool -CommandType Application -ErrorAction Ignore | Select-Object -First 1
    $report.tools+=@{name=$tool; path=$cmd.Source; fileVersion=$cmd.FileVersionInfo.FileVersion}
}
$report | ConvertTo-Json -Depth 5
