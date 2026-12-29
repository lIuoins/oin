// Node 18+。只支持 OIN 使用的单行注册头和显式调用配置。
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, basename, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
if (process.argv.length !== 2) throw Error('用法: node scripts/lint-skills.mjs');
const docs = new Map(), files = new Set(), skills = new Map();
let errors = 0;
function fail(file, msg) {
    console.error(file + ': ' + msg);
    errors++;
}
function scan(dir) {
    for (const entry of readdirSync(join(root, dir), {withFileTypes:true})) {
        const file = dir ? dir + '/' + entry.name : entry.name;
        if (entry.isDirectory()) {
            if (!['.git','node_modules'].includes(entry.name)) scan(file);
        } else if (entry.isFile()) {
            files.add(file);
            if (file.endsWith('.md')) docs.set(file, readFileSync(join(root,file),'utf8'));
        }
    }
}

// 仅支持仓库使用的单行标量。布尔策略不接受带引号的字符串。
function fields(lines) {
    const values = new Map();
    for (const line of lines) {
        if (/^\s*(#|$)/.test(line)) continue;
        const pair = /^([a-z_]+): +(.+?)\s*$/.exec(line);
        if (!pair || values.has(pair[1])) return null;
        let value = pair[2];
        if (value.startsWith('"')) {
            try { value = JSON.parse(value); } catch { return null; }
        } else if (/^'(?:[^']|'')*'$/.test(value)) value = value.slice(1,-1).replaceAll("''","'");
        else {
            value = value.replace(/\s+#.*$/,'').trim();
            if (/:\s|^[#"'[\]{}!&*|>@%]|^(?:null|true|false|~)$/i.test(value)) return null;
        }
        if (!value.trim()) return null;
        values.set(pair[1],value);
    }
    return values;
}
function explicitPolicy(raw) {
    const sections = new Map();
    let current, indent;
    for (const line of raw.replace(/^\uFEFF/,'').split(/\r?\n/)) {
        if (/^\s*(#|$)/.test(line)) continue;
        const heading = /^(interface|policy):\s*(?:#.*)?$/.exec(line);
        if (heading) {
            current = heading[1];
            if (sections.has(current)) return false;
            sections.set(current,[]);
            indent = undefined;
        } else {
            const space = /^ +/.exec(line)?.[0];
            if (!current || !space || (indent && space!==indent)) return false;
            indent = space;
            sections.get(current).push(line.trim());
        }
    }
    const policy = sections.get('policy');
    return policy?.length===1 && /^allow_implicit_invocation: +false(?: +#.*)?$/.test(policy[0])
        && (!sections.has('interface') || fields(sections.get('interface'))?.size>0);
}

scan('');
const usageFile = 'oin-setup/references/usage.md';
const usageText = (docs.get(usageFile) || '').replace(/^\uFEFF/, '');
if (!usageText.startsWith('## 空技能调用用法提示')) fail(usageFile, '缺少全局空技能调用用法提示原文（须以 ## 空技能调用用法提示 开头）');

for (const dir of new Set([...files].filter(f => /(^|\/)oin-[^/]+\/(SKILL\.md|agents\/openai\.yaml)$/.test(f))
    .map(f => f.replace(/\/(SKILL\.md|agents\/openai\.yaml)$/, '')))) {
    if (!docs.has(dir+'/SKILL.md')) fail(dir,'缺少 SKILL.md');
}
for (const [file, text] of docs) {
    if (basename(file) !== 'SKILL.md') continue;
    const dir = dirname(file), name = basename(dir);
    if (!/^oin-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) || name.length > 64 || skills.has(name))
        fail(file,'技能目录名无效或重复');
    skills.set(name,file);
    const header = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(text);
    const meta = header && fields(header[1].split(/\r?\n/));
    if (meta?.size!==2 || meta.get('name')!==name || !meta.has('description'))
        fail(file,'检查注册头 name、单行 description 和目录名');
    const policy = dir + '/agents/openai.yaml';
    if (!files.has(policy) || !explicitPolicy(readFileSync(join(root,policy),'utf8')))
        fail(policy,'需要 OIN 显式调用配置');
    if (/^\*\*仅查看用法。?\*\*/m.test(text))
        fail(file,'不应再包含内联帮助行 **仅查看用法**（已统一迁至 oin-setup/references/usage.md）');
}

const readme = docs.get('README.md') || '';
const table = (docs.get('oin-mode/SKILL.md') || '').split(/^## 技能选择表\s*$/m)[1]?.split(/^## /m)[0] || '';
if (!skills.size || !table) fail('oin-mode/SKILL.md','缺少技能或选择表');
for (const m of readme.matchAll(/(\d+) 个技能/g))
    if (+m[1] !== skills.size) fail('README.md','技能总数应为 '+skills.size);
for (const [name,file] of skills) {
    const label = '[\x60$'+name+'\x60]('+file+')';
    if (readme.split(/\r?\n/).filter(s => s.trim().split('|')[1]?.trim()===label && s.trim().startsWith('|')).length !== 1)
        fail('README.md','检查技能索引 '+name);
    if (name !== 'oin-mode' && table.split(/\r?\n/).filter(s =>
        s.includes('['+name+' · ') && s.trimEnd().endsWith('](../'+file+')')).length !== 1)
        fail('oin-mode/SKILL.md','检查技能选择表 '+name);
}

function slug(s) {
    return s.toLowerCase().replace(/[^\p{L}\p{N} _-]/gu,'').replaceAll(' ','-');
}
for (const [file,text] of docs) {
    let fence, lang;
    for (const [i,line] of text.split(/\r?\n/).entries()) {
        const at = file+':'+(i+1);
        const marker = /^ {0,3}(\x60{3,}|~{3,})(.*)$/.exec(line);
        if (marker && !fence) {
            fence = marker[1];
            lang = marker[2].trim().toLowerCase();
            continue;
        }
        if (marker && marker[1].startsWith(fence) && !marker[2].trim()) {
            fence = undefined;
            continue;
        }
        if (fence && !['bash','powershell'].includes(lang)) continue;
        for (const [,name] of line.matchAll(/\$(oin-[a-z0-9-]+)/g))
            if (!skills.has(name)) fail(at,'未知调用名 '+name);
        const paths = fence ? line.matchAll(/(?:^|\s)(?:\.\/)?(scripts\/[\w.-]+)/g)
                            : line.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g);
        for (const [,url] of paths) {
            if (/^[a-z]+:\/\//i.test(url)) continue;
            let path, anchor;
            try { [path,anchor] = decodeURIComponent(url).split('#'); }
            catch { fail(at,'无效链接 '+url); continue; }
            const target = path ? relative(root,resolve(root,dirname(file),path)).replaceAll('\\','/') : file;
            if (!files.has(target)) fail(at,'文件不存在 '+url);
            else if (anchor && ![...(docs.get(target)||'').matchAll(/^#{1,6} +(.+)$/gm)].some(m => slug(m[1]) === anchor))
                fail(at,'标题不存在 '+url);
        }
    }
}
const delegationFile = 'oin-mode/references/delegation.md';
const delegationText = docs.get(delegationFile) || '';
const roleSection = delegationText.split(/^## 角色表\s*$/m)[1]?.split(/^## /m)[0];
if (!roleSection) fail(delegationFile, '缺少 ## 角色表');
else {
    const roleIds = new Set();
    for (const line of roleSection.split(/\r?\n/)) {
        if (!line.trim().startsWith('|')) continue;
        const cols = line.split('|').slice(1, -1).map(s => s.trim());
        if (cols.length < 4 || cols[0] === '角色标识' || /^[-:]+$/.test(cols[0])) continue;
        const id = cols[0].replaceAll('`', '');
        const promptPath = cols[2].replaceAll('`', '');
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || roleIds.has(id))
            fail(delegationFile, '角色标识无效或重复 ' + id);
        roleIds.add(id);
        const target = relative(root, resolve(root, dirname(delegationFile), promptPath)).replaceAll('\\', '/');
        if (!files.has(target)) fail(delegationFile, '角色约定文件不存在 ' + promptPath);
    }
}
if (errors) process.exitCode = 1;
else console.log('检查通过，技能 '+skills.size+'，Markdown '+docs.size);
