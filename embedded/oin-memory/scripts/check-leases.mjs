// 仅检查离线文本，不连接设备，也不改写输入。
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';

async function check(path) {
    if (!path || process.argv.length !== 3) {
        throw new Error('用法：node check-leases.mjs 记录文件.tsv');
    }
    const input = createReadStream(path, { encoding: 'utf8' });
    const lines = createInterface({ input, crlfDelay: Infinity });
    const seen = new Set();
    const active = new Map();
    const owners = new Map();
    let line = 0, returned = 0, peak = 0, drained = false;
    for await (const raw of lines) {
        line++;
        if (line === 1) {
            if (raw.replace(/^\uFEFF/, '') !== 'event\tbuffer\tlease') {
                throw new Error('首行应为 event、buffer、lease 三列，以制表符分隔');
            }
            continue;
        }
        if (drained) throw new Error('排空标记后仍有记录，请按独立采集窗口拆分');
        if (raw === 'drain\t-\t-') {
            drained = true;
            continue;
        }
        const fields = raw.split('\t');
        const [event, buffer, lease] = fields;
        if (fields.length !== 3 || !['take', 'give'].includes(event)
            || ![buffer, lease].every(x => x !== '-' && /^[A-Za-z0-9_.:-]+$/.test(x))) {
            throw new Error('第 ' + line + ' 行事件或标识无效');
        }
        const fail = message => {
            console.error('第 ' + line + ' 行，' + message + '，缓冲区 ' + buffer + '，借用 ' + lease);
            return 1;
        };
        if (event === 'take') {
            if (seen.has(lease)) return fail('重复借用编号');
            if (owners.has(buffer)) return fail('缓冲区尚未归还就被复用，原借用 ' + owners.get(buffer));
            seen.add(lease);
            active.set(lease, buffer);
            owners.set(buffer, lease);
            peak = Math.max(peak, active.size);
        } else {
            if (!seen.has(lease)) return fail('归还缺少对应借出');
            if (!active.has(lease)) return fail('重复归还');
            if (active.get(lease) !== buffer) return fail('归还的缓冲区与借出记录不符');
            active.delete(lease);
            owners.delete(buffer);
            returned++;
        }
    }
    if (!seen.size) throw new Error('没有可核对的借用记录');
    console.log('借出 ' + seen.size + '，归还 ' + returned + '，峰值 ' + peak + '，未还 ' + active.size);
    for (const [lease, buffer] of active) console.log('未还 ' + lease + '，缓冲区 ' + buffer);
    if (!drained) {
        console.error('没有排空标记，无法判定最终余额');
        return 2;
    }
    if (active.size) {
        console.error('排空后仍有未还记录，需复核实际归还路径和日志完整性');
        return 1;
    }
    return 0;
}

try {
    process.exitCode = await check(process.argv[2]);
} catch (error) {
    console.error('无法判定：' + error.message);
    process.exitCode = 2;
}
