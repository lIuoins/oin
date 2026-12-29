import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { existsSync, mkdtempSync, readFileSync, writeFileSync, rmSync, mkdirSync, copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../',import.meta.url));
const read = file => readFileSync(file,'utf8');
function run(cmd,args,status=0,cwd=root) {
    const r = spawnSync(cmd,args,{cwd,encoding:'utf8',timeout:30000,
        env:{...process.env,CODEX_HOME:cwd}});
    if (r.error) throw r.error;
    assert.equal(r.status,status,cmd+' '+r.stderr+' '+r.stdout);
    return r.stdout+r.stderr;
}
function check(name,fn) {
    const dir = mkdtempSync(join(tmpdir(),'oin-regression-'));
    try {
        fn(dir);
        console.log('PASS '+name);
    } catch(e) {
        console.error('FAIL '+name,e);
        process.exitCode = 1;
    } finally { rmSync(dir,{recursive:true,force:true}); }
}

const audit = join(root,'quality/oin-show-me-your-work');
const hasPwsh = spawnSync('pwsh',['-NoProfile','-NonInteractive','-Command','$PSVersionTable.PSVersion.Major'],{encoding:'utf8',timeout:10000}).status === 0;
function checkIf(cond,name,reason,fn) {
    if (!cond) { console.log('SKIP '+name+' ('+reason+')'); return; }
    check(name,fn);
}
check('install-rules.mjs',dir => {
    const script = join(root,'oin-setup/scripts/install-rules.mjs');
    const codexHome = join(dir,'.codex');
    const claudeHome = join(dir,'.claude');
    const agyHome = join(dir,'.gemini/config');
    mkdirSync(codexHome,{recursive:true});
    mkdirSync(claudeHome,{recursive:true});
    mkdirSync(agyHome,{recursive:true});
    const env = {...process.env,CODEX_HOME:codexHome,CLAUDE_CONFIG_DIR:claudeHome,USERPROFILE:dir,HOME:dir};
    const call = (args) => {
        const r = spawnSync(process.execPath,[script,...args,'--json'],{cwd:dir,env,encoding:'utf8',timeout:30000});
        if (r.error) throw r.error;
        return {status:r.status,data:JSON.parse(r.stdout)};
    };
    // 1. 只读检查
    const chk = call(['--check']);
    assert.equal(chk.status,0);
    assert.equal(chk.data.find(x=>x.id==='codex').rules.communication,'create');
    assert.equal(chk.data.find(x=>x.id==='claude').rules.usage,'append');
    assert.equal(chk.data.find(x=>x.id==='antigravity').path,join(agyHome,'AGENTS.md'));
    assert(!existsSync(join(codexHome,'AGENTS.md')));
    // 2. 保留用户原有文本并安装
    const userNote = '用户自定义规则\r\n';
    writeFileSync(join(claudeHome,'CLAUDE.md'),userNote);
    const app = call(['--apply']);
    assert.equal(app.status,0);
    const codexText = read(join(codexHome,'AGENTS.md'));
    const claudeText = read(join(claudeHome,'CLAUDE.md'));
    const agyText = read(join(agyHome,'AGENTS.md'));
    assert(codexText.includes('$oin-mode'));
    assert(claudeText.startsWith(userNote));
    assert(claudeText.includes('/oin-mode') && !claudeText.includes('$oin-mode'));
    assert(agyText.includes('/oin-mode') && !agyText.includes('$oin-mode'));
    assert(!existsSync(join(claudeHome,'CLAUDE.md.bak')));
    // 3. 再次检查应为 current
    const again = call(['--check']);
    assert.equal(again.data.find(x=>x.id==='codex').rules.communication,'current');
    assert.equal(again.data.find(x=>x.id==='claude').rules.usage,'current');
    // 4. 卸载仅移除受管区块，保留用户文本
    const uni = call(['--uninstall','--target','claude']);
    assert.equal(uni.status,0);
    assert.equal(read(join(claudeHome,'CLAUDE.md')),userNote);
    // 5. 手动篡改受管区应拒绝覆盖
    writeFileSync(join(codexHome,'AGENTS.md'),codexText.replace('## 回复偏好','## 被修改'));
    const bad = call(['--apply','--target','codex']);
    assert.equal(bad.status,1);
    assert.match(bad.data[0].error,/手动修改/);
    // 6. Codex AGENTS.override.md 生效时应跳过
    writeFileSync(join(codexHome,'AGENTS.override.md'),'override');
    const ov = call(['--check','--target','codex']);
    assert.equal(ov.status,1);
    assert.match(ov.data[0].error,/AGENTS\.override\.md/);
});

checkIf(hasPwsh,'communication.ps1','未安装 pwsh',dir => {
    const script = join(root,'oin-setup/scripts/communication.ps1');
    const target = join(dir,'AGENTS.md');
    function call(args='',status=0,fixture) {
        const prepare = fixture === undefined ? '' :
            "[IO.File]::WriteAllBytes((Join-Path $env:CODEX_HOME 'AGENTS.md'),[Convert]::FromBase64String('"+Buffer.from(fixture).toString('base64')+"')); ";
        const out = run('pwsh',['-NoProfile','-NonInteractive','-Command',
            "$ErrorActionPreference='Stop'; "+prepare+"& '"+script.replaceAll("'","''")+"' "+args+" | ConvertTo-Json -Compress"],status,dir);
        return status ? out : JSON.parse(out);
    }
    function apply(action,fixture) {
        const before = call('',0,fixture);
        assert.equal(before.Path,target);
        assert.equal(before.Action,action);
        assert.equal(before.Applied,false);
        assert.equal(call('-Apply -ExpectedState '+before.State).Applied,true);
        const installed = read(target);
        assert.equal(call().Action,'current');
        assert.equal(call('-Apply').Applied,false);
        assert.equal(read(target),installed);
        return installed;
    }
    const preview = call();
    assert(!existsSync(target));
    const block = apply('create');
    assert(block.includes('## 回复偏好'));
    const prefix = '\uFEFF用户规则\r\n';
    writeFileSync(target,prefix);
    assert.match(call('-Apply -ExpectedState '+preview.State,1),/stale preview/);
    assert.equal(read(target),prefix);
    const appended = apply('append');
    assert(appended.startsWith(prefix));
    assert(!/(?<!\r)\n/.test(appended));
    const old = '## 回复偏好\n旧版';
    const digest = createHash('sha256').update(old).digest('hex').toUpperCase();
    const previous = '<!-- OIN:communication sha256='+digest+' -->\n'+old+'\n<!-- /OIN:communication -->\n';
    assert.equal(apply('update','before\n'+previous+'after\n'),'before\n'+block+'after\n');
    for (const [text,reason] of [
        [block.replace('回复偏好','用户编辑'),/changed manually/],
        [block+block,/malformed/],
        [block.split('<!-- /OIN')[0],/malformed/]
    ]) {
        assert.match(call('-Apply',1,text),reason);
        assert.equal(read(target),text);
    }
    const commBeforeUsage = read(target);
    const usagePreview = call('-Rule usage');
    assert.equal(usagePreview.Action,'append');
    assert.equal(call('-Rule usage -Apply -ExpectedState '+usagePreview.State).Applied,true);
    const withUsage = read(target);
    assert(withUsage.includes('OIN:communication'));
    assert(withUsage.includes('## 空技能调用用法提示'));
    assert.equal(call('-Rule usage').Action,'current');
    assert.equal(call('').Action,'current');
    assert(withUsage.startsWith(commBeforeUsage));
    writeFileSync(join(dir,'AGENTS.override.md'),'override');
    assert.match(call('',1),/override.md is active/);
});

const git = process.platform === 'win32' ? spawnSync('where.exe',['git.exe'],{encoding:'utf8'}).stdout?.split(/\r?\n/)[0] : '';
const gitBash = git && resolve(git,'../../bin/bash.exe');
const bash = process.env.OIN_BASH || (gitBash && existsSync(gitBash) ? gitBash : 'bash');
for (const shell of ['pwsh',bash]) {
    checkIf(shell !== 'pwsh' || hasPwsh,shell+' log','未安装 pwsh',dir => {
        const ps = shell === 'pwsh';
        const script = ps ? 'log.ps1' : 'log.sh';
        copyFileSync(join(audit,'scripts',script),join(dir,script));
        const args = ps ? ['-NoProfile','-File',script] : [script];
        const file = 'nested/log.tsv';
        assert.match(run(shell,[...args,file],1,dir),/用法|usage/);
        assert(!existsSync(join(dir,file)));
        const header = read(join(audit,'references/decision-log-template.tsv')).trimEnd();
        const fields = ['验证',' =1','+2','-3','@a\tb\r\nc'];
        let expected = header+'\n';
        for (let n=0;n<2;n++) {
            run(shell,[...args,file,...fields],0,dir);
            const log = read(join(dir,file));
            assert(log.startsWith(expected));
            assert.match(log.slice(expected.length),/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ\t验证\t' =1\t'\+2\t'-3\t'@a b  c\n$/);
            expected = log;
        }
    });
}

check('check-leases.mjs',dir => {
    const base = join(root,'embedded/oin-memory');
    const test = (file,status) => run(process.execPath,[join(base,'scripts/check-leases.mjs'),file],status,dir);
    assert.match(test(join(base,'references/camera-ok.tsv'),0),/峰值 2，未还 0/);
    assert.match(test(join(base,'references/camera-residual.tsv'),1),/排空后仍有未还/);
    for (const [events,status,reason] of [
        ['take B L\ntake B M',1,/尚未归还/],
        ['take B L\ngive B L\ngive B L',1,/重复归还/],
        ['take B L\ngive C L',1,/不符/],
        ['take B L',2,/没有排空标记/],
        ['drain - -\ntake B L',2,/排空标记后/],
        ['bad',2,/事件或标识无效/]
    ]) {
        const file = join(dir,'trace.tsv');
        const raw = 'event\tbuffer\tlease\n'+events.replaceAll(' ','\t');
        writeFileSync(file,raw);
        assert.match(test(file,status),reason);
        assert.equal(read(file),raw);
    }
});

check('lint',dir => {
    run(process.execPath,['scripts/lint-skills.mjs']);
    for (const sub of ['scripts','oin-mode/agents','oin-mode/references','oin-mode/playbooks','oin-mode/principles','oin-setup/references']) mkdirSync(join(dir,sub),{recursive:true});
    const script = 'scripts/lint-skills.mjs';
    copyFileSync(join(root,script),join(dir,script));
    const lint = (status,...args) => run(process.execPath,[script,...args],status,dir);
    const file = join(dir,'oin-mode/SKILL.md');
    const policy = join(dir,'oin-mode/agents/openai.yaml');
    const delegation = join(dir,'oin-mode/references/delegation.md');
    const usage = join(dir,'oin-setup/references/usage.md');
    const comm = join(dir,'oin-setup/references/communication.md');
    const workflows = join(dir,'oin-mode/workflows.md');
    const principles = join(dir,'oin-mode/principles.md');
    const base = '---\nname: oin-mode\ndescription: 示例\n---\n\n## 强制执行规则\n\n- **全档底线**：第 1 条\n- **按档升级**：第 2 条\n\n1. **规则一**\n2. **规则二**\n\n## 技能选择表\n\n保留正文\n';
    writeFileSync(usage,'## 空技能调用用法提示\n\n规则正文\n');
    writeFileSync(comm,'## 回复偏好\n\n规则正文\n');
    writeFileSync(join(dir,'oin-mode/playbooks/example.md'),'# 示例流程\n');
    writeFileSync(join(dir,'oin-mode/principles/example.md'),'# 示例原则\n');
    writeFileSync(workflows,'| [示例流程](playbooks/example.md) |\n');
    writeFileSync(principles,'| [示例原则](principles/example.md) |\n');
    writeFileSync(delegation,'## 角色表\n\n| 角色标识 | 显示名 | 约定文件 | 职责边界 |\n|---|---|---|---|\n');
    writeFileSync(file,base.replace('## 技能选择表','**仅查看用法** old\n\n## 技能选择表'));
    writeFileSync(join(dir,'README.md'),'| [\x60$oin-mode\x60](oin-mode/SKILL.md) | 示例 |\n1 个技能，1 条核心原则，1 个场景流程\n');
    writeFileSync(policy,'policy:\n  allow_implicit_invocation: true\n');
    assert.match(lint(1),/显式调用/);
    writeFileSync(policy,read(join(root,'oin-mode/agents/openai.yaml')));
    assert.match(lint(1),/不应再包含内联帮助行/);
    writeFileSync(file,base.replace('name: oin-mode\ndescription: 示例','description: "示例: 保留"\nname: oin-mode')
        +'\n~~~\n[无效示例](missing.md) $oin-example\n~~~\n');
    writeFileSync(policy,'policy:\n    allow_implicit_invocation: false # explicit\ninterface:\n    display_name: "OIN"\n');
    lint(0);
    writeFileSync(usage,'错误的开头\n');
    assert.match(lint(1),/缺少全局空技能调用用法提示原文/);
    writeFileSync(usage,'## 空技能调用用法提示\n\n规则正文\n');
    writeFileSync(comm,'错误的开头\n');
    assert.match(lint(1),/缺少全局回复偏好原文/);
    writeFileSync(comm,'## 回复偏好\n\n'+'a'.repeat(24000));
    assert.match(lint(1),/24000 字节上限/);
    writeFileSync(comm,'\uFEFF## 回复偏好\n\n规则正文\n');
    assert.match(lint(1),/UTF-8 BOM/);
    writeFileSync(comm,'## 回复偏好\n\n规则正文\n');
    writeFileSync(workflows,'| 空 |\n');
    assert.match(lint(1),/工作流程索引/);
    writeFileSync(workflows,'| [示例流程](playbooks/example.md) |\n');
    writeFileSync(principles,'| 空 |\n');
    assert.match(lint(1),/工程原则索引/);
    writeFileSync(principles,'| [示例原则](principles/example.md) |\n');
    writeFileSync(join(dir,'README.md'),'| [\x60$oin-mode\x60](oin-mode/SKILL.md) | 示例 |\n1 个技能，9 条核心原则，9 个场景流程\n');
    const countOut = lint(1);
    assert.match(countOut,/核心原则数应为 1/);
    assert.match(countOut,/场景流程数应为 1/);
    writeFileSync(join(dir,'README.md'),'| [\x60$oin-mode\x60](oin-mode/SKILL.md) | 示例 |\n1 个技能，1 条核心原则，1 个场景流程\n');
    writeFileSync(file,base.replace('第 2 条','第 1 条'));
    const tierOut = lint(1);
    assert.match(tierOut,/重复引用条号 1/);
    assert.match(tierOut,/第 2 条未纳入/);
    writeFileSync(file,base);
    writeFileSync(policy,'policy:\n  allow_implicit_invocation: "false"\n');
    assert.match(lint(1),/显式调用/);
    writeFileSync(policy,read(join(root,'oin-mode/agents/openai.yaml')));
    writeFileSync(file,base.replace('name: oin-mode','name: wrong')+'[坏链接](missing.md) [标题](#missing) $oin-unknown');
    const out = lint(1);
    for (const reason of ['注册头','文件不存在','标题不存在','未知调用名']) assert(out.includes(reason));
});


function analyze(script,input,status,pattern,args=[]) {
    const r = spawnSync(process.execPath,[join(root,script),...args,'-'],{input:JSON.stringify(input),encoding:'utf8',timeout:10000});
    assert.equal(r.status,status,r.stderr+r.stdout);
    if (pattern) assert.match(r.stdout+r.stderr,pattern);
    return r.stdout && JSON.parse(r.stdout);
}

check('evidence',()=>{
    const script = 'oin-mode/scripts/check-evidence.mjs';
    const goal = {id:'test',env:'host',version:'v2',expected:'ok'};
    const row = {...goal,status:'通过',action:'test',actual:'ok',evidence:'stdout',exitCode:0};
    const test = (change,status,pattern)=>analyze(script,{plan:[goal],results:[{...row,...change}]},status,pattern);
    assert.equal(analyze(script,{plan:[goal],results:[row]},0).summaryCheck,'未核对');
    assert.equal(analyze(script,{plan:[goal],results:[row],summary:[row]},0).summaryCheck,'一致');
    assert.equal(analyze(script,{plan:[goal],results:[row],summary:[]},2).summaryCheck,'不一致');
    const manual = {...row,exitCode:undefined};
    analyze(script,{plan:[{...goal,kind:'manual'}],results:[manual]},0);
    test({exitCode:undefined},2,/缺少退出码/);
    const lost = {...manual,status:'无法判定',reason:'输出中断'};
    const incomplete = analyze(script,{plan:[{...goal,expectedExit:0}],results:[lost]},1);
    assert.equal(incomplete.records,'一致');
    assert.equal(incomplete.acceptance,'未全部通过');
    test({exitCode:1},2,/退出码/);
    test({env:'board'},2,/环境不符/);
    test({version:'v1'},2,/版本不符/);
    test({status:'失败',exitCode:1},1);
    test({status:'无法判定',reason:'缺输出'},1);
    test({status:'未执行'},2,/缺少原因/);
    analyze(script,{plan:[{...goal,expectedExit:1}],results:[{...row,exitCode:1}]},0);
    analyze(script,{plan:[goal],results:[row],summary:[{...row,env:'board'}]},2,/汇总/);
    const board = {id:'hw',status:'未执行',reason:'无设备'};
    const data = {plan:[goal,{...goal,id:'hw',env:'board'}],results:[row,board]};
    assert.equal(analyze(script,data,1).counts.未执行,1);
    const missing = analyze(script,{...data,summary:[row]},2,/汇总遗漏/);
    assert.equal(missing.records,'一致');
    assert.equal(missing.summaryCheck,'不一致');
    analyze(script,{...data,results:[row]},2,/缺少结果/);
    analyze(script,{...data,results:[row,row]},2,/重复/);
});

check('benchmark',dir=>{
    const script = 'engineering/oin-benchmark-checklist/scripts/benchmark.mjs';
    const rows = Array.from({length:10},(_,i)=>({group:i%2?'B':'A',ms:i%2?80:100,work:10,errors:0,timeouts:0,retries:0}));
    const report = analyze(script,rows,0);
    assert.equal(report.A.ms.median,100);
    assert.equal(report.B.workPerSecond.median,125);
    assert.equal(report.throughputGainPct,25);
    assert(Math.abs(report.timeReductionPct-20)<1e-8);
    analyze(script,rows.slice(2),2,/至少/);
    const changed = edit => [{...rows[0],...edit},...rows.slice(1)];
    analyze(script,changed({group:'B'}),2,/交替/);
    analyze(script,changed({ms:0}),2,/耗时/);
    assert.equal(analyze(script,changed({ms:130}),0).outcome,'未测出差异');
    const timed = rows.map(r=>({...r,ms:60000,work:r.group==='A'?6000:7200}));
    const mode = ['--mode','duration'];
    assert.equal(analyze(script,timed,1).outcome,'不可比');
    const fixed = analyze(script,timed,0,null,mode);
    assert.equal(fixed.outcome,'可比较');
    assert.equal(fixed.timeReductionPct,undefined);
    assert.equal(fixed.B.workPerSecond.median,120);
    assert(Math.abs(fixed.throughputGainPct-20)<1e-8);
    const first = change=>[{...timed[0],...change},...timed.slice(1)];
    analyze(script,first({ms:59999}),1,/测量窗口/,mode);
    analyze(script,first({work:8000}),0,/未测出差异/,mode);
    assert.equal(analyze(script,first({errors:1}),1,null,mode).throughputGainPct,undefined);
    analyze(script,timed,2,/模式必须/,['--mode','unknown']);
    analyze(script,changed({work:0}),1,/工作量/);
    assert.equal(analyze(script,changed({errors:1,timeouts:2,retries:3}),1).timeReductionPct,undefined);
    const requests = changed({errors:1}).map(r=>({...r,attempts:10}));
    assert.equal(analyze(script,requests,1).A.errorRatePct,2);
    analyze(script,changed({attempts:10}),2,/部分轮次/);
    for (const name of ['A','B']) writeFileSync(join(dir,name+'.mjs'),'console.log(JSON.stringify({work:1,errors:0,timeouts:0,retries:0}))');
    const r = spawnSync(process.execPath,[join(root,script),'--run',process.execPath,'A.mjs','B.mjs'],{cwd:dir,encoding:'utf8',timeout:30000});
    assert([0,1].includes(r.status),r.stderr);
    assert.equal(r.stderr.trim().split(/\r?\n/).map(s=>JSON.parse(s).group).join(''),'ABABABABAB');
    assert.equal(JSON.parse(r.stdout).B.n,5);
    for (const name of ['A','B']) writeFileSync(join(dir,name+'.mjs'),
        'console.log(JSON.stringify('+JSON.stringify(timed[name==='A'?0:1])+'))');
    const live = spawnSync(process.execPath,[join(root,script),...mode,'--run',process.execPath,'A.mjs','B.mjs'],
        {cwd:dir,encoding:'utf8',timeout:30000});
    assert.equal(live.status,0,live.stderr);
    assert.equal(JSON.parse(live.stdout).B.workPerSecond.median,120);
    writeFileSync(join(dir,'A.mjs'),'console.log(JSON.stringify({work:1,errors:0,timeouts:0,retries:0}))');
    assert.match(run(process.execPath,[join(root,script),...mode,'--run',process.execPath,'A.mjs','B.mjs'],2,dir),/耗时无效/);
    writeFileSync(join(dir,'A.mjs'),'process.exit(7)');
    assert.match(run(process.execPath,[join(root,script),'--run',process.execPath,'A.mjs','B.mjs'],2,dir),/运行失败 7/);
});

check('feature map',dir=>{
    const base = join(root,'engineering/oin-create-verification-skill');
    const script = join(base,'scripts/lint-feature-map.mjs');
    const example = join(base,'references/feature-map-example');
    run(process.execPath,[script,example]);
    const doc = read(join(example,'search.md')).replaceAll('\r\n','\n');
    const index = join(dir,'README.md'), file = join(dir,'search.md');
    const lint = (status,pattern)=>assert.match(run(process.execPath,[script,dir],status),pattern);
    lint(2,/缺少 README/);
    writeFileSync(file,doc);
    writeFileSync(index,'[未找到](missing.md)');
    lint(1,/无效功能链接[\s\S]*未被索引/);
    writeFileSync(index,'[搜索](search.md)');
    writeFileSync(file,doc.replace('control-notes 操作','实际工具名操作'));
    lint(1,/工具名/);
    writeFileSync(file,doc.replace('## 子功能','## 注意事项'));
    lint(1,/顺序/);
    writeFileSync(file,doc.split('## 注意事项')[0]+'## 注意事项\n<!-- empty -->');
    lint(1,/为空/);
    writeFileSync(file,doc+'\n~~~md\n## 示例标题\n~~~\n');
    lint(0,/结构通过/);
    writeFileSync(join(dir,'wiring.md'),'# 硬件接线说明\n\n引脚分配');
    writeFileSync(index,'## 功能\n[搜索](search.md)\n## 其他\n[硬件接线说明](wiring.md)\n[附件](assets/pin.png)');
    lint(0,/功能文件 1/);
    writeFileSync(join(dir,'extra.md'),doc);
    lint(0,/疑似功能未被索引/);
    writeFileSync(index,'## 功能\n[搜索](search.md)\n[缺失](missing.md)');
    lint(1,/无效功能链接/);
});

check('sync-skill-tables.mjs',dir => {
    run(process.execPath,['scripts/sync-skill-tables.mjs','--check']);
    for (const sub of ['scripts','oin-mode']) mkdirSync(join(dir,sub),{recursive:true});
    const script = 'scripts/sync-skill-tables.mjs';
    copyFileSync(join(root,script),join(dir,script));
    const sync = (status,...args) => run(process.execPath,[script,...args],status,dir);
    writeFileSync(join(dir,'oin-mode/SKILL.md'),
        '---\nname: oin-mode\ndescription: 示例总控。其余说明\n---\n\n## 技能选择表\n\n### 核心管理（根目录）\n\n1. [oin-setup · 设置工具](../oin-setup/SKILL.md)\n');
    writeFileSync(join(dir,'README.md'),'# 标题\n\n## 技能列表\n\n旧内容\n\n## 下节\n');
    assert.match(sync(1,'--check'),/不一致/);
    assert.match(sync(0),/已同步/);
    const readme = read(join(dir,'README.md'));
    assert(readme.includes('| [`$oin-mode`](oin-mode/SKILL.md) | 示例总控 |'));
    assert(readme.includes('| [`$oin-setup`](oin-setup/SKILL.md) | 设置工具 |'));
    assert(readme.includes('## 下节'));
    assert.match(sync(0,'--check'),/已同步/);
});
