import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { digest, snapshot } from './atomic-write.mjs';

function quote(value) {
    if (Array.isArray(value)) return '['+value.map(quote).join(', ')+']';
    return JSON.stringify(value).replaceAll('\x7f','\\u007f');
}

function render(id, name, file, doc, pref) {
    if (!doc?.trim()) throw Error('角色约定为空或缺失 '+file);
    const fields = {
        name: id,
        nickname_candidates: id==='intern'?['Intern']:undefined,
        description: 'OIN '+name+'，仅在主代理明确指定此角色时使用。',
        developer_instructions: '先阅读 '+file+'，按该角色约定及主代理本次授权执行。不得自行增派。相对链接以约定文件为准。',
        model: pref.model,
        model_reasoning_effort: pref.reasoning_effort
    };
    const body = Object.entries(fields).filter(([,v])=>v!==undefined)
        .map(([k,v])=>k+' = '+quote(v)+'\n').join('');
    return '# OIN role '+id+' sha256='+digest(body)+'\n'+body;
}

export function codexRole(id,name,file,doc,pref,remove=false) {
    if (['default','worker','explorer'].includes(id)) throw Error('与 Codex 内置角色重名 '+id);
    const home=process.env.CODEX_HOME || join(homedir(),'.codex');
    if (!isAbsolute(home) || !existsSync(home)) throw Error('Codex 主目录不存在或不是绝对路径');
    const dir=join(home,'agents'), path=join(dir,id+'.toml');
    const before=snapshot(path);
    if (before!==null) {
        const body=before.slice(before.indexOf('\n')+1);
        if (before!=='# OIN role '+id+' sha256='+digest(body)+'\n'+body ||
            !body.startsWith('name = '+quote(id)+'\n'))
            throw Error('同名文件未受管或已被外部修改，禁止覆盖或删除 '+path);
    }
    // Codex 按 name 识别角色，其他文件也可能声明同名角色。
    if (existsSync(dir)) for (const entry of readdirSync(dir)) {
        if (!/\.toml$/i.test(entry) || entry===id+'.toml') continue;
        const raw=snapshot(join(dir,entry));
        if (entry.toLowerCase()===id+'.toml' ||
            new RegExp('^\\s*["\x27]?name["\x27]?\\s*=\\s*["\x27]'+id+'["\x27]','m').test(raw))
            throw Error('原生角色同名冲突 '+entry);
    }
    // 缺少约定时仍允许清理受管角色，但不能把它判为已同步。
    const expected=remove && !doc?.trim()?null:render(id,name,file,doc,pref);
    const status=before===null?'missing':before===expected?'current':'outdated';
    return {path,before,after:remove?null:expected,status};
}
