#requires -Version 7.2
[CmdletBinding()]
param(
    [switch]$Apply,
    [string]$ExpectedState,
    [ValidateSet('communication','usage')][string]$Rule = 'communication'
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$utf8 = [Text.UTF8Encoding]::new($false,$true)
$root = if ($env:CODEX_HOME) { $env:CODEX_HOME } else { Join-Path $HOME '.codex' }
if (![IO.Path]::IsPathFullyQualified($root)) { throw 'CODEX_HOME must be absolute.' }
$root = [IO.Path]::GetFullPath($root)
if (![IO.Directory]::Exists($root)) { throw 'Codex home missing or inaccessible.' }
$target = Join-Path $root 'AGENTS.md'
$override = Join-Path $root 'AGENTS.override.md'
$config = if ($Rule -eq 'usage') {
    @{File='../references/usage.md'; Marker='OIN:usage'; Heading='## 空技能调用用法提示'; Prefix='.oin-usage-'}
} else {
    @{File='../references/communication.md'; Marker='OIN:communication'; Heading='## 回复偏好'; Prefix='.oin-communication-'}
}
$source = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot $config.File))

function Assert-OinRegularPath([string]$Path) {
    $file = [IO.FileInfo]::new($Path)
    if ($file.LinkTarget -or [IO.Directory]::Exists($Path)) { throw "Unsafe target: $Path" }
    for ($dir = $file.Directory; $null -ne $dir; $dir = $dir.Parent) {
        if ($dir.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "Linked directory: $dir" }
    }
    if ($file.Exists -and ($file.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw "Linked file: $Path" }
}
function Get-OinDigest([string]$Value) {
    [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($utf8.GetBytes($Value)))
}
function Read-OinRaw([string]$Path) {
    $text = $utf8.GetString([IO.File]::ReadAllBytes($Path))
    if ($text.Contains([char]0)) { throw "Invalid text: $Path" }
    return $text
}
function Get-OinSnapshot {
    Assert-OinRegularPath $target
    Assert-OinRegularPath $override
    Assert-OinRegularPath $source
    if ([IO.File]::Exists($override) -and (Read-OinRaw $override).Trim([char]0xfeff).Trim()) {
        throw 'AGENTS.override.md is active. No files changed.'
    }
    $body = (Read-OinRaw $source).TrimStart([char]0xfeff).TrimEnd().Replace("`r`n","`n")
    if (!$body.StartsWith($config.Heading) -or $body.Contains($config.Marker)) { throw 'Invalid template.' }
    $exists = [IO.File]::Exists($target)
    $old = if ($exists) { Read-OinRaw $target } else { '' }
    $hash = Get-OinDigest $body
    $state = Get-OinDigest "$exists|$target|$hash|$old"
    return @{Body=$body; Exists=$exists; Old=$old; Hash=$hash; State=$state}
}
$snap = Get-OinSnapshot
$old = $snap.Old
$bom = if ($old.StartsWith([string][char]0xfeff,[StringComparison]::Ordinal)) { [string][char]0xfeff } else { '' }
$text = $old.Substring($bom.Length)
$nl = if ($text.Contains("`r`n")) { "`r`n" } else { "`n" }
$end = "<!-- /$($config.Marker) -->"
$block = ("<!-- $($config.Marker) sha256=$($snap.Hash) -->`n$($snap.Body)`n$end").Replace("`n",$nl)
$pattern = '(?ms)^<!-- ' + [regex]::Escape($config.Marker) + ' sha256=([A-F0-9]{64}) -->\r?\n(.*?)\r?\n<!-- /' + [regex]::Escape($config.Marker) + ' -->(?=\r?$)'
$parts = [regex]::Matches($text,$pattern)
$count = [regex]::Matches($text,'(?i)' + [regex]::Escape($config.Marker)).Count
if ($count -eq 0) {
    if ($text.Contains($snap.Body.Replace("`n",$nl))) { throw 'Unmanaged copy already present. Review manually.' }
    $action = if (!$snap.Exists) { 'create' } else { 'append' }
    $sep = if (!$text) { '' } elseif ($text.EndsWith("`n")) { $nl } else { $nl+$nl }
    $new = $old+$sep+$block+$nl
} else {
    if ($count -ne 2 -or $parts.Count -ne 1) { throw 'Duplicate or malformed OIN markers.' }
    $m = $parts[0]
    $stored = $m.Groups[1].Value
    if ((Get-OinDigest ($m.Groups[2].Value.Replace("`r`n","`n"))) -cne $stored) {
        throw 'Managed text changed manually. Review before updating.'
    }
    $action = if ($snap.Hash -ceq $stored) { 'current' } else { 'update' }
    $new = $bom+$text.Remove($m.Index,$m.Length).Insert($m.Index,$block)
}
$result = [ordered]@{Action=$action; Path=$target; State=$snap.State; Applied=$false}
if ($Apply -and $action -ne 'current') {
    if ($ExpectedState -cne $snap.State) { throw 'Missing or stale preview. Check again.' }
    $tmp = Join-Path $root ($config.Prefix+[guid]::NewGuid()+'.tmp')
    try {
        [IO.File]::WriteAllBytes($tmp,$utf8.GetBytes($new))
        if ((Read-OinRaw $tmp) -cne $new -or (Get-OinSnapshot).State -cne $snap.State) {
            throw 'Content changed before write.'
        }
        if ($snap.Exists) { [IO.File]::Replace($tmp,$target,[NullString]::Value) }
        else { [IO.File]::Move($tmp,$target) }
        $result.Applied = $true
        if ((Read-OinRaw $target) -cne $new) { throw 'Write completed but readback failed. Inspect target.' }
    } finally {
        if ([IO.File]::Exists($tmp)) { [IO.File]::Delete($tmp) }
    }
}
[pscustomobject]$result
