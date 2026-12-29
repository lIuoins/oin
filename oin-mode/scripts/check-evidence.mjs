import {readFileSync} from 'node:fs';

const text = v => typeof v === 'string' && v.trim().length > 0;
function index(rows,label) {
    if (!Array.isArray(rows) || (!rows.length && label==='plan')) throw Error(label+' 需要数组且计划不能为空');
    const map = new Map();
    for (const row of rows) {
        if (!text(row?.id) || map.has(row.id)) throw Error(label+' 缺失或重复 id '+row?.id);
        map.set(row.id,row);
    }
    return map;
}

try {
    const file = process.argv[2];
    if (process.argv.length !== 3) throw Error('用法: node check-evidence.mjs 文件.json 或 -');
    const data = JSON.parse(readFileSync(file==='-'?0:file,'utf8').replace(/^\uFEFF/,''));
    const plan = index(data.plan,'plan'), results = index(data.results,'results');
    const summary = data.summary === undefined ? null : index(data.summary,'summary');
    const errors = [], summaryErrors = [], counts = {通过:0,失败:0,未执行:0,无法判定:0};
    for (const id of new Set([...plan.keys(),...results.keys(),...(summary?.keys() ?? [])])) {
        const goal = plan.get(id), row = results.get(id);
        if (summary) {
            const entry = summary.get(id);
            if (!row || !goal || entry?.status !== row.status ||
                ['env','version'].some(k=>entry && k in entry && entry[k]!==goal[k]))
                summaryErrors.push(id+' 汇总遗漏或状态不符');
        }
        if (!goal && !row) continue;
        const issue = msg => errors.push(id+' '+msg);
        if (!goal || !row) { issue(!goal ? '不在计划中' : '缺少结果'); continue; }
        for (const key of ['env','version','expected'])
            if (!text(goal[key])) issue('计划缺少 '+key);
        if (!text(row.status) || !Object.hasOwn(counts,row.status)) { issue('状态无效'); continue; }
        counts[row.status]++;
        if (goal.kind !== undefined && !['command','manual'].includes(goal.kind)) issue('操作类型无效');
        if ('expectedExit' in goal && !Number.isInteger(goal.expectedExit)) issue('预期退出码无效');
        if (['未执行','无法判定'].includes(row.status) && !text(row.reason)) issue('缺少原因');
        if (row.status === '未执行') {
            if ('exitCode' in row || 'actual' in row) issue('未执行却有运行结果');
            continue;
        }
        if (row.env !== goal.env) issue('环境不符');
        if (row.version !== goal.version) issue('版本不符，复核旧证据');
        if (!text(row.action)) issue('缺少操作');
        if (row.status !== '无法判定' && (!text(row.actual) || !text(row.evidence))) issue('缺少实际结果或证据位置');
        if ('exitCode' in row && !Number.isInteger(row.exitCode)) issue('退出码无效');
        if (row.status === '通过' && 'exitCode' in row && row.exitCode !== (goal.expectedExit ?? 0))
            issue('退出码与通过判据不符');
        const command = goal.kind === 'command' || 'expectedExit' in goal || 'exitCode' in row;
        if (goal.kind === 'manual' && command) issue('手动操作与退出码冲突');
        if (row.status === '通过' && !command && goal.kind !== 'manual')
            issue('通过项缺少退出码或明确的手动操作类型');
        if (command && row.status === '通过' && !('exitCode' in row)) issue('通过项缺少退出码');
    }
    const summaryCheck = !summary ? '未核对' : summaryErrors.length ? '不一致' : '一致';
    const acceptance = errors.length ? '需复核' : counts.通过 === plan.size ? '全部记录为通过' : '未全部通过';
    console.log(JSON.stringify({counts,records:errors.length?'有冲突':'一致',acceptance,summaryCheck,errors,summaryErrors}));
    if (errors.length || summaryErrors.length) process.exitCode = 2;
    else if (counts.通过 !== plan.size) process.exitCode = 1;
} catch(e) { console.error(e.message); process.exitCode = 2; }
