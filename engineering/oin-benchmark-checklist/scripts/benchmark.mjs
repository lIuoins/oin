import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {performance} from 'node:perf_hooks';

function stats(values) {
    values.sort((a,b)=>a-b);
    const m = Math.floor(values.length/2);
    return {min:values[0],median:values.length%2 ? values[m] : (values[m-1]+values[m])/2,max:values.at(-1)};
}

// 仅显式 --run 执行，计时包含进程启动和退出。
function execute([exe,a,b,n='5'],mode) {
    if (!exe || !a || !b || !/^\d+$/.test(n) || +n<5 || +n>1000) throw Error('需要可执行文件、A/B 参数和 5..1000 轮');
    const rows = [];
    for (let i=0;i<2*n;i++) {
        const group = i%2 ? 'B':'A';
        const start = performance.now();
        const timeout = mode==='duration' ? 120000 : 60000;
        const r = spawnSync(exe,[group==='A'?a:b],{encoding:'utf8',timeout,shell:false});
        const ms = performance.now()-start;
        let sample;
        try {
            if (r.error || r.status !== 0) throw Error(r.error?.message ?? String(r.status));
            sample = JSON.parse(r.stdout);
        } catch (e) {
            console.error(JSON.stringify({round:i+1,group,exitCode:r.status,signal:r.signal,
                processMs:ms,stdout:r.stdout,stderr:r.stderr}));
            throw Error('第 '+(i+1)+' 轮 '+group+' 运行失败 '+e.message);
        }
        const row = {...sample,group,ms:mode==='duration' ? sample?.ms : ms};
        if (r.stderr) row.processStderr = r.stderr;
        console.error(JSON.stringify(row));
        validate(row,i);
        rows.push(row);
    }
    return rows;
}
function validate(r,i) {
    if (r?.group !== (i%2?'B':'A')) throw Error('第 '+(i+1)+' 轮未按 A/B 交替');
    if (!Number.isFinite(r.ms) || r.ms<=0) throw Error('耗时无效');
    for (const k of ['work','errors','timeouts','retries'])
        if (!Number.isSafeInteger(r[k]) || r[k]<0) throw Error('计数无效 '+k);
    if ('attempts' in r && (!Number.isSafeInteger(r.attempts) || r.attempts<=0 || r.errors>r.attempts))
        throw Error('请求总数无效');
    if (!Number.isFinite(1000*r.work/r.ms) || (r.work && 1000*r.work/r.ms===0)) throw Error('吞吐量超出范围');
}
function summarize(rows,mode) {
    if (!Array.isArray(rows) || rows.length<10 || rows.length%2) throw Error('每组至少 5 轮且等量');
    const warnings = [];
    for (const [i,r] of rows.entries()) {
        validate(r,i);
        if (!r.work || (mode==='work' && r.work!==rows[0].work)) warnings.push('第 '+(i+1)+' 轮工作量为空或不等');
        if (mode==='duration' && r.ms!==rows[0].ms) warnings.push('第 '+(i+1)+' 轮测量窗口不等');
        if (r.errors || r.timeouts || r.retries) warnings.push('第 '+(i+1)+' 轮有错误、超时或重试');
    }
    if (rows.some(r=>'attempts' in r) && !rows.every(r=>'attempts' in r)) throw Error('部分轮次缺少请求总数');
    const report = {mode,warnings,outcome:'不可比'};
    for (const group of ['A','B']) {
        const samples = rows.filter(r=>r.group===group);
        const total = key => samples.reduce((sum,r)=>sum+r[key],0);
        report[group] = {n:samples.length,ms:stats(samples.map(r=>r.ms)),
            workPerSecond:stats(samples.map(r=>1000*r.work/r.ms)),
            work:total('work'),errors:total('errors'),timeouts:total('timeouts'),retries:total('retries')};
        if ('attempts' in samples[0]) report[group].errorRatePct = 100*total('errors')/total('attempts');
    }
    const {A,B} = report;
    if (!warnings.length) {
        if (mode==='work') report.timeReductionPct = 100*(1-B.ms.median/A.ms.median);
        report.throughputGainPct = 100*(B.workPerSecond.median/A.workPerSecond.median-1);
        if (!Number.isFinite(report.throughputGainPct) || (mode==='work' && !Number.isFinite(report.timeReductionPct)))
            throw Error('改善比例超出数值范围');
        const metric = mode==='work' ? 'ms' : 'workPerSecond';
        const a=A[metric], b=B[metric];
        if (Math.abs(a.median-b.median) <= Math.max(a.max-a.min,b.max-b.min)) {
            report.outcome = '未测出差异';
            warnings.push('未测出差异，'+metric+' 中位数差值未超过组内极差');
        } else report.outcome = '可比较';
    }
    return report;
}
try {
    const argv = process.argv.slice(2);
    let mode = 'work';
    if (argv[0]==='--mode') {
        mode = argv[1];
        argv.splice(0,2);
    }
    if (!['work','duration'].includes(mode)) throw Error('模式必须为 work 或 duration');
    const [file,...args] = argv;
    if (!file || (file==='--run' ? args.length>4 : args.length)) throw Error('用法: node benchmark.mjs [--mode work|duration] 文件.json 或 - 或 --run 可执行文件 A参数 B参数 [轮数]');
    const rows = file==='--run' ? execute(args,mode) : JSON.parse(readFileSync(file==='-'?0:file,'utf8').replace(/^\uFEFF/,''));
    const report = summarize(rows,mode);
    console.log(JSON.stringify(report));
    if (report.outcome==='不可比') process.exitCode = 1;
} catch(e) { console.error(e.message); process.exitCode = 2; }
