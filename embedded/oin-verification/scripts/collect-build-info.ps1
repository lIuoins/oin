#requires -Version 7.2
param([Parameter(Mandatory)][string[]]$Artifact,[string[]]$Config,
      [string]$Board,[string]$Compiler,[string]$Sdk,[string]$Flags)
$ErrorActionPreference='Stop'
$rows=foreach ($file in @($Artifact)+@($Config)) {
    if (!$file) { continue }
    $entry=Get-Item -LiteralPath $file
    if ($entry.PSIsContainer) { throw "需要文件 $file" }
    [ordered]@{path=$entry.FullName; bytes=$entry.Length; modifiedUtc=$entry.LastWriteTimeUtc;
        sha256=(Get-FileHash -LiteralPath $file).Hash}
}
[ordered]@{declared=@{board=$Board; compiler=$Compiler; sdk=$Sdk; flags=$Flags}
    files=@($rows)} | ConvertTo-Json -Depth 4
