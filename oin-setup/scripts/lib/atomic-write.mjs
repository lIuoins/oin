import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { dirname, isAbsolute, join } from 'node:path';
import { lstatSync, readFileSync, renameSync, unlinkSync, writeFileSync, linkSync } from 'node:fs';

export const digest = data => createHash('sha256').update(data).digest('hex');
export function assertEntry(st,isTarget,path) {
    if (st?.isSymbolicLink()) throw Error('拒绝符号链接 '+path);
    if (st && (isTarget ? !st.isFile() : !st.isDirectory())) throw Error('路径类型错误 '+path);
}
export function decodeText(raw,path) {
    const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(raw);
    if (text.includes('\0')) throw Error('文件含空字节 '+path);
    return text;
}
export function assertSnapshot(actual,expected,path) {
    if (actual!==expected) throw Error('文件变化或回读不符 '+path);
}
export function assertRegularPath(path) {
    if (!isAbsolute(path)) throw Error('需要绝对路径 '+path);
    for (let p=path;;p=dirname(p)) {
        const st=lstatSync(p,{throwIfNoEntry:false});
        assertEntry(st,p===path,p);

        if (dirname(p)===p) break;
    }
}
export function snapshot(path) {
    assertRegularPath(path);
    try {
        return decodeText(readFileSync(path),path);
    } catch (e) {
        if (e.code==='ENOENT') return null;
        throw e;
    }
}

// 在 PowerShell 内再次校验旧内容，防止启动子进程期间的更改被覆盖。
const ps=String.raw`
$ErrorActionPreference='Stop'
$p=$env:OIN_TARGET
$t=$env:OIN_TEMP
$owned=$false
function Assert-OinSnapshot {
    for ($dir=[IO.DirectoryInfo]::new([IO.Path]::GetDirectoryName($p)); $dir; $dir=$dir.Parent) {
        if ($dir.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'redirected parent' }
    }
    $item=Get-Item -Force -LiteralPath $p -ErrorAction SilentlyContinue
    if ($item -and ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'redirected' }
    if ($env:OIN_BEFORE -eq 'missing') {
        if ($item) { throw 'target created' }
    } else {
        $hash=[Security.Cryptography.SHA256]::Create().ComputeHash([IO.File]::ReadAllBytes($p))
        if ([BitConverter]::ToString($hash).Replace('-','') -ne $env:OIN_BEFORE) { throw 'changed' }
    }
}
try {
    if ($env:OIN_DELETE -eq '1') {
        Assert-OinSnapshot
        [IO.File]::Delete($p)
    } else {
        $bytes=[Convert]::FromBase64String([Console]::In.ReadToEnd())
        Assert-OinSnapshot
        $stream=[IO.File]::Open($t,'CreateNew','Write','None')
        $owned=$true
        try { $stream.Write($bytes,0,$bytes.Length) } finally { $stream.Dispose() }
        if ([Convert]::ToBase64String([IO.File]::ReadAllBytes($t)) -cne [Convert]::ToBase64String($bytes)) { throw 'temporary file mismatch' }
        Assert-OinSnapshot
        if ($env:OIN_BEFORE -eq 'missing') { [IO.File]::Move($t,$p) }
        else { [IO.File]::Replace($t,$p,[NullString]::Value) }
        $owned=$false
    }
} finally { if ($owned) { [IO.File]::Delete($t) } }
`;

// null 表示不存在。调用者传入读取时的原文，禁止隐式覆盖。
export function writeAtomic(path, next, before) {
    const verify=expected=>{
        assertSnapshot(snapshot(path),expected,path);
    };
    verify(before);
    if (before===next) return;
    const tmp=join(dirname(path),'.oin-'+randomUUID()+'.tmp');
    if (process.platform==='win32') {
        const result=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',ps],{
            input:Buffer.from(next??'').toString('base64'),encoding:'utf8',timeout:30000,
            env:{...process.env,OIN_TARGET:path,OIN_TEMP:tmp,OIN_DELETE:next===null?'1':'0',
                OIN_BEFORE:before===null?'missing':digest(before)}
        });
        if (result.error) throw result.error;
        if (result.status!==0) throw Error('PowerShell 写入失败 '+path+' '+result.stderr.trim());
    } else if (next===null) unlinkSync(path);
    else {
        const mode=before===null?0o600:lstatSync(path).mode & 0o777;
        writeFileSync(tmp,next,{flag:'wx',mode});
        try {
            if (snapshot(tmp)!==next) throw Error('临时文件回读不一致');
            verify(before);
            if (before===null) linkSync(tmp,path);
            else renameSync(tmp,path);
        } finally { if (lstatSync(tmp,{throwIfNoEntry:false})) unlinkSync(tmp); }
    }
    verify(next);
}
