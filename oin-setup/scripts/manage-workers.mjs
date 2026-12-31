#!/usr/bin/env node
import { existsSync, mkdirSync, readdirSync, readFileSync, rmdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { snapshot, assertRegularPath, writeAtomic, digest } from './lib/atomic-write.mjs';
import { planPreference } from './lib/worker-preference.mjs';
import { codexRole } from './lib/codex-role.mjs';
import { preference } from './lib/strict-json.mjs';

const setup=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const mode=resolve(setup,'../oin-mode');
const registry=join(mode,'references/delegation.md');
const workers=join(mode,'workers');
const contract=id=>join(workers,id+'.md');
const config=id=>join(setup,id+'.local.json');
const valid=id=>/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) && !/^(con|prn|aux|nul|com\d|lpt\d)$/.test(id);
const [op,...args]=process.argv.slice(2);
const flags=new Set(['json','check','apply','codex']);
function requireThat(ok,msg) { if (!ok) throw Error(msg); }

function options() {
    const fields={list:['id'],check:[],sync:['id','models','inherited'],add:['id','name','scope','trigger','skills'],remove:['id'],
        set:['id','model','effort','models','inherited'],reset:['id','field','models','inherited']};
    requireThat(Object.hasOwn(fields,op),'用法: manage-workers.mjs list|check|add|remove|set|reset|sync [--id ID] [--json]');
    const out=Object.create(null);
    const write=!['list','check'].includes(op);
    const allowed=new Set([...fields[op],'codex','json','check',...(write?['apply','expect']:[])]);
    for (let i=0;i<args.length;i++) {
        const key=args[i].slice(2);
        requireThat(args[i].startsWith('--') && allowed.has(key) && !(key in out),'参数无效或重复 '+args[i]);
        const value=flags.has(key)?true:args[++i];
        requireThat(value===true || (value?.trim() && !value.startsWith('--') && !/[\x00-\x1f]/.test(value)),'缺少或无效参数 '+key);
        out[key]=value;
    }
    requireThat(!(out.check && out.apply),'--check 与 --apply 冲突');
    if (op==='sync') requireThat(out.codex,'sync 需要 --codex');
    if (write || out.id) requireThat(out.id && valid(out.id),'角色标识无效');
    if (out.apply) requireThat(out.expect,'请先预览，再传 --expect 预览的 state');
    return out;
}

function table(raw) {
    const nl=raw.includes('\r\n')?'\r\n':'\n';
    const lines=raw.split(nl);
    const start=lines.indexOf('## 角色表');
    requireThat(start>=0 && lines.lastIndexOf('## 角色表')===start,'缺少或重复角色表');
    const rows=new Map();
    let header=-1, end=-1;
    for (let i=start+1;i<lines.length && !lines[i].startsWith('## ');i++) {
        const line=lines[i].trim();
        if (!line.startsWith('|')) {
            if (header>=0) requireThat(!line,'角色表含未识别内容，第 '+(i+1)+' 行');
            continue;
        }
        if (header<0) {
            requireThat(line==='| 角色标识 | 显示名 | 约定文件 | 职责边界 |' &&
                lines[i+1]?.replaceAll(' ','')==='|---|---|---|---|','角色表头异常');
            header=i;
            end=++i;
            continue;
        }
        const cols=line.split('|').map(v=>v.trim());
        const id=cols[1]?.slice(1,-1);
        requireThat(i===end+1 && cols.length===6 && !cols[5] && cols[1]==='`'+id+'`' && valid(id) &&
            cols[2] && cols[3]==='`../workers/'+id+'.md`' && cols[4] && !rows.has(id),'角色行无效或重复，第 '+(i+1)+' 行');
        rows.set(id,{id,name:cols[2],scope:cols[4],index:i});
        end=i;
    }
    requireThat(header>=0,'找不到角色表头');
    return {lines,nl,rows,end};
}

function inventory(rows,id,codex) {
    const issues=[],roles=[];
    if (id) requireThat(rows.has(id),'角色未登记');
    for (const role of rows.values()) {
        if (id && role.id!==id) continue;
        const entry={id:role.id,name:role.name,scope:role.scope};
        try { entry.preference=preference(snapshot(config(role.id))); }
        catch { entry.preference=null; issues.push(role.id+' 配置无法判定'); }
        if (!id) {
            try { requireThat(snapshot(contract(role.id))?.trim(),'空约定'); }
            catch { issues.push(role.id+' 约定缺失或不可读'); }
        }
        if (codex && entry.preference) {
            try {
                const file=contract(role.id);
                const {path,status}=codexRole(role.id,role.name,file,snapshot(file),entry.preference);
                entry.native={path,status};
                if (status!=='current') issues.push(role.id+' 原生角色 '+status);
            } catch (e) { entry.native={status:'conflict'}; issues.push(role.id+' '+e.message); }
        }
        roles.push(entry);
    }
    if (!id) {
        assertRegularPath(join(workers,'__path_check__'));
        for (const [dir,suffix] of [[setup,'.local.json'],[workers,'.md']]) {
            if (!existsSync(dir)) continue;
            for (const name of readdirSync(dir)) {
                if (name.endsWith(suffix) && !rows.has(name.slice(0,-suffix.length))) issues.push('未登记 '+name);
            }
        }
    }
    if (op==='check') {
        if (issues.length) process.exitCode=1;
        return {registered:roles.length,issues};
    }
    return {roles,issues};
}

function buildRole(o) {
    for (const key of ['name','scope','trigger','skills'])
        requireThat(o[key] && !/[|\x60<>\[\]\\]/.test(o[key]),'缺失或不安全字段 '+key);
    const ids=o.skills==='none'?[]:o.skills.split(',');
    const selection=snapshot(join(mode,'SKILL.md')).split(/^## 技能选择表\s*$/m)[1]?.split(/^## /m)[0]??'';
    const links=ids.map(id=>{
        requireThat(valid(id) && id.startsWith('oin-') && id!=='oin-setup','专项标识无效');
        const row=selection.split(/\r?\n/).find(l=>l.includes('['+id+' · '));
        const path=row?.match(/\]\(\.\.\/([a-z-]+\/oin-[a-z0-9-]+\/SKILL\.md)\)$/)?.[1];
        requireThat(path?.endsWith('/'+id+'/SKILL.md') && snapshot(resolve(mode,'..',path)),'未登记专项 '+id);
        return '['+id+'](../../'+path+')';
    });
    return ['# '+o.name,'','派发条件：'+o.trigger,'职责与禁区：'+o.scope,
        '输入：主代理交付的任务版本、范围、材料、权限和验收条件。不得越权或自行增派。',
        '可按需查阅的专项：'+(links.join('、')||'无')+'。先读全实际入口正文再执行。',
        '按[验收与证据](../references/evidence.md)回报交付物，区分通过、失败、未执行和无法判定。',
        '遇阻、范围变化、缺少授权或需人工决策时立即停止并回报主代理。',''].join('\n');
}

function commit(changes,guards) {
    const lock=join(setup,'.workers-lock');
    mkdirSync(lock);
    const done=[];
    const createdDirs=[];
    try {
        for (const [path,old] of guards) requireThat(snapshot(path)===old,'并发冲突 '+path);
        for (const dir of new Set(changes.map(c=>dirname(c.path)))) {
            if (!existsSync(dir)) { mkdirSync(dir); createdDirs.push(dir); }
        }
        for (const change of changes) {
            writeAtomic(change.path,change.after,change.before);
            done.push(change);
        }
    } catch (error) {
        const failures=[];
        for (const c of done.reverse()) {
            try { writeAtomic(c.path,c.before,c.after); } catch { failures.push(c.path); }
        }
        for (const dir of createdDirs.reverse()) { try { rmdirSync(dir); } catch { failures.push(dir); } }
        for (const c of changes) {
            try { if (snapshot(c.path)!==c.before) failures.push(c.path); } catch { failures.push(c.path); }
        }
        throw Error(error.message+(failures.length?'；需人工核对 '+[...new Set(failures)].join(', '):'；目标文件未变或已恢复'));
    } finally { rmdirSync(lock); }
}

function main() {
    const o=options(), id=o.id;
    const raw=snapshot(registry);
    const {lines,nl,rows,end}=table(raw);
    if (op==='list' || op==='check') return inventory(rows,id,o.codex);
    requireThat(op==='add'?!rows.has(id):rows.has(id),op==='add'?'角色已登记':'角色未登记，请先新增');
    const file=contract(id), local=config(id);
    const doc=snapshot(file), old=snapshot(local);
    const guards=[[registry,raw],[file,doc],[local,old]];
    const changes=[];
    const plan=(path,before,after)=>{ if (before!==after) changes.push({path,before,after}); };
    let row,preview,removedPreference;
    if (op==='add') {
        requireThat(doc===null && old===null,'存在未登记文件，禁止覆盖');
        preview=buildRole(o);
        row='| `'+id+'` | '+o.name+' | `../workers/'+id+'.md` | '+o.scope+' |';
        lines.splice(end+1,0,row);
        plan(file,null,preview);
        plan(registry,raw,lines.join(nl));
    } else if (op==='remove') {
        removedPreference=preference(old);
        [row]=lines.splice(rows.get(id).index,1);
        plan(registry,raw,lines.join(nl));
        plan(file,doc,null);
        plan(local,old,null);
    } else {
        const {next,changed}=planPreference(old,op,o,()=>
            new TextDecoder('utf8',{fatal:true}).decode(readFileSync(0)));
        preview=next;
        if (changed) plan(local,old,JSON.stringify(next,null,2)+'\n');
    }
    let native;
    if (o.codex) {
        const role=codexRole(id,o.name??rows.get(id)?.name,file,op==='add'?preview:doc,
            op==='add'?{}:removedPreference??preview,op==='remove');
        guards.push([role.path,role.before]);
        plan(role.path,role.before,role.after);
        native={path:role.path,status:role.status};
    }
    const state=digest(JSON.stringify([op,id,guards,changes]));
    if (o.apply) {
        requireThat(o.expect===state,'预览已过期，请重新核对');
        if (changes.length) commit(changes,guards);
    }
    const report={op,id,state,row,preview,nativeBefore:native,applied:Boolean(o.apply && changes.length),
        changes:changes.map(c=>({path:c.path,action:c.after===null?'删除':c.before===null?'创建':'更新'}))};
    if (report.applied && ['add','remove'].includes(op)) {
        const lint=resolve(setup,'../scripts/lint-skills.mjs');
        if (!existsSync(lint)) report.lint='未执行，缺少检查器';
        else {
            const run=spawnSync(process.execPath,[lint],{encoding:'utf8',timeout:30000});
            report.lint=run.error?.message || (run.stdout+run.stderr).trim();
            if (run.status!==0) process.exitCode=1;
        }
    }
    return report;
}

const output=data=>console.log(JSON.stringify(data,null,args.includes('--json')?0:2));
try { output(main()); } catch (e) { output({error:e.message}); process.exitCode=2; }
