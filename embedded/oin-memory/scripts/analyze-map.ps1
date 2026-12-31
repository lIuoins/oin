#requires -Version 7.2
# GNU ld MAP。只统计完整落入单一区域的输出段，LMA 单列，不推测 NOLOAD。
param([Parameter(Mandatory)][string]$Path,[string]$Baseline)
$ErrorActionPreference='Stop'
function Read-OinMap($file) {
    $regions=@()
    $sections=@()
    $phase=0
    $pending=''
    foreach ($line in (Get-Content -LiteralPath $file)) {
        if ($line -match '^Memory Configuration\s*$') { $phase=1; continue }
        if ($line -match '^Linker script and memory map\s*$') { $phase=2; continue }
        if ($line -match '^Cross Reference Table') { break }
        if ($phase -eq 1 -and $line -match '^\s*(\S+)\s+0x(\w+)\s+0x(\w+)') {
            if ($Matches[1] -eq '*default*') { continue }
            $regions+=@{name=$Matches[1]; start=[Convert]::ToUInt64($Matches[2],16); size=[Convert]::ToUInt64($Matches[3],16)}
        }
        if ($phase -ne 2) { continue }
        if ($pending -and $line -match '^\s+0x') { $line=$pending+' '+$line }
        $pending=''
        if ($line -match '^(\S+)\s*$') { $pending=$Matches[1]; continue }
        if ($line -notmatch '^(\S+)\s+0x(\w+)\s+0x(\w+)(?:\s+load address 0x(\w+))?') {
            if ($line -match '^\.') { throw "无法解析输出段 $line" }
            continue
        }
        $name=$Matches[1]
        $addr=[Convert]::ToUInt64($Matches[2],16)
        $size=[Convert]::ToUInt64($Matches[3],16)
        $load=$Matches[4]
        if (!$size) { continue }
        $sectionEnd=[decimal]$addr+$size
        $owners=@($regions | Where-Object {
            $_.size -and [decimal]$addr -lt ([decimal]$_.start+$_.size) -and $sectionEnd -gt $_.start
        })
        if ($owners.Count -gt 1) { throw "区域重叠 $name" }
        $region=$null
        if ($owners.Count) {
            $region=$owners[0].name
            if ($addr -lt $owners[0].start -or $sectionEnd -gt ([decimal]$owners[0].start+$owners[0].size)) { throw "段越界 $name" }
        }
        $sections+=[pscustomobject]@{name=$name; region=$region; vma=$addr; bytes=$size; explicitLmaHex=$load}
    }
    if (!$regions.Count -or !$sections.Count) { throw '需要带 Memory Configuration 和输出段的 GNU ld MAP' }
    foreach ($r in $regions) {
        $end=$r.start
        $used=0
        foreach ($s in ($sections | Where-Object region -CEQ $r.name | Sort-Object vma)) {
            if ([decimal]$s.vma -lt $end) { throw "输出段重叠 $($s.name)" }
            $end=[decimal]$s.vma+$s.bytes
            $used+=$s.bytes
        }
        $r.vmaBytes=$used
        $r.unassignedBytes=$r.size-$used
    }
    @{regions=$regions; sections=$sections}
}
$result=Read-OinMap $Path
if ($Baseline) {
    $before=Read-OinMap $Baseline
    foreach ($r in $result.regions) {
        $old=@($before.regions | Where-Object { $_.name -ceq $r.name -and $_.start -eq $r.start -and $_.size -eq $r.size })
        if ($old.Count -eq 1) { $r.deltaBytes=$r.vmaBytes-$old[0].vmaBytes }
    }
}
$result | ConvertTo-Json -Depth 5
