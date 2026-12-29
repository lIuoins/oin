#!/usr/bin/env node
// Node 18+。统一管理 Codex / Claude Code / Antigravity 的全局 OIN 规则受管区块。
import { createHash, randomUUID } from 'node:crypto';
import {
    copyFileSync, existsSync, lstatSync, readFileSync,
    renameSync, unlinkSync, writeFileSync
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { fileURLToPath } from 'node:url';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const utf8Decoder = new TextDecoder('utf-8', { fatal: true });

const RULES = {
    communication: {
        key: 'communication',
        label: '回复偏好',
        marker: 'OIN:communication',
        heading: '## 回复偏好',
        source: resolve(scriptDir, '../references/communication.md'),
    },
    usage: {
        key: 'usage',
        label: '空技能调用用法提示',
        marker: 'OIN:usage',
        heading: '## 空技能调用用法提示',
        source: resolve(scriptDir, '../references/usage.md'),
    },
};

function buildAgents() {
    const home = homedir();
    return [
        {
            id: 'codex',
            label: 'Codex',
            dir: process.env.CODEX_HOME || join(home, '.codex'),
            envVar: 'CODEX_HOME',
            file: 'AGENTS.md',
            overrideFile: 'AGENTS.override.md',
            prefix: '$oin-',
            maxBytes: null,
        },
        {
            id: 'claude',
            label: 'Claude Code',
            dir: process.env.CLAUDE_CONFIG_DIR || join(home, '.claude'),
            envVar: 'CLAUDE_CONFIG_DIR',
            file: 'CLAUDE.md',
            overrideFile: null,
            prefix: '/oin-',
            maxBytes: null,
        },
        {
            id: 'antigravity',
            label: 'Antigravity',
            dir: join(home, '.gemini', 'config'),
            envVar: null,
            file: 'AGENTS.md',
            overrideFile: null,
            prefix: '/oin-',
            maxBytes: 24000,
        },
    ];
}

function sha256Hex(value) {
    return createHash('sha256').update(value, 'utf8').digest('hex').toUpperCase();
}

function assertRegularPath(filePath) {
    if (!isAbsolute(filePath)) throw new Error(`路径必须为绝对路径: ${filePath}`);
    const full = resolve(filePath);
    if (existsSync(full)) {
        const st = lstatSync(full);
        if (st.isSymbolicLink()) throw new Error(`拒绝操作符号链接: ${full}`);
        if (!st.isFile()) throw new Error(`目标不是普通文件: ${full}`);
    }
    let cur = dirname(full);
    while (true) {
        if (existsSync(cur)) {
            const st = lstatSync(cur);
            if (st.isSymbolicLink()) throw new Error(`拒绝操作含符号链接的目录: ${cur}`);
        }
        const parent = dirname(cur);
        if (parent === cur) break;
        cur = parent;
    }
}

function readUtf8Strict(filePath) {
    const buf = readFileSync(filePath);
    const text = utf8Decoder.decode(buf);
    if (text.includes('\0')) throw new Error(`文件包含无效空字节: ${filePath}`);
    return text;
}

function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function loadRuleBody(rule, prefix) {
    assertRegularPath(rule.source);
    let body = readUtf8Strict(rule.source).replace(/^\uFEFF/, '').trimEnd().replace(/\r\n/g, '\n');
    if (!body.startsWith(rule.heading) || body.includes(rule.marker)) {
        throw new Error(`规则模板无效: ${rule.source}`);
    }
    if (prefix !== '$oin-') {
        body = body.replaceAll('$oin-', prefix);
    }
    return body;
}

function detectAgents(agents) {
    return agents.map(agent => {
        const dir = resolve(agent.dir);
        const installed = existsSync(dir) && lstatSync(dir).isDirectory();
        const target = join(dir, agent.file);
        const override = agent.overrideFile ? join(dir, agent.overrideFile) : null;
        return { ...agent, dir, installed, target, override };
    });
}

function checkOverride(agent) {
    if (!agent.override) return;
    assertRegularPath(agent.override);
    if (existsSync(agent.override)) {
        const text = readUtf8Strict(agent.override).replace(/^\uFEFF/, '').trim();
        if (text) throw new Error(`${agent.overrideFile} 已生效，跳过以免覆盖用户规则`);
    }
}

function planRuleInText(raw, rule, body) {
    const bom = raw.startsWith('\uFEFF') ? '\uFEFF' : '';
    const text = raw.slice(bom.length);
    const nl = text.includes('\r\n') ? '\r\n' : '\n';
    const hash = sha256Hex(body);
    const end = `<!-- /${rule.marker} -->`;
    const block = `<!-- ${rule.marker} sha256=${hash} -->\n${body}\n${end}`.replaceAll('\n', nl);
    const pattern = new RegExp(
        `^<!-- ${escapeRegExp(rule.marker)} sha256=([A-F0-9]{64}) -->\\r?\\n([\\s\\S]*?)\\r?\\n<!-- \\/${escapeRegExp(rule.marker)} -->(?=\\r?$)`,
        'm'
    );
    const markerHits = (text.match(new RegExp(escapeRegExp(rule.marker), 'gi')) || []).length;
    const match = pattern.exec(text);

    if (markerHits === 0) {
        const normalizedBody = body.replaceAll('\n', nl);
        if (text.includes(normalizedBody)) {
            throw new Error(`已存在未受管的 ${rule.label} 文本，请先人工核对`);
        }
        const action = raw.length === 0 ? 'create' : 'append';
        const sep = text.length === 0 ? '' : (text.endsWith('\n') ? nl : nl + nl);
        return { action, next: raw + sep + block + nl, block, match: null };
    }
    if (markerHits !== 2 || !match) {
        throw new Error(`${rule.marker} 标记重复或损坏，请先人工核对`);
    }
    const storedHash = match[1];
    const currentBody = match[2].replace(/\r\n/g, '\n');
    if (sha256Hex(currentBody) !== storedHash) {
        throw new Error(`${rule.label} 受管区已被手动修改，已跳过以免覆盖`);
    }
    if (storedHash === hash) {
        return { action: 'current', next: raw, block, match };
    }
    const nextText = text.slice(0, match.index) + block + text.slice(match.index + match[0].length);
    return { action: 'update', next: bom + nextText, block, match };
}

function removeRuleFromText(raw, rule) {
    const bom = raw.startsWith('\uFEFF') ? '\uFEFF' : '';
    const text = raw.slice(bom.length);
    const pattern = new RegExp(
        `^<!-- ${escapeRegExp(rule.marker)} sha256=([A-F0-9]{64}) -->\\r?\\n([\\s\\S]*?)\\r?\\n<!-- \\/${escapeRegExp(rule.marker)} -->(?=\\r?$)`,
        'm'
    );
    const markerHits = (text.match(new RegExp(escapeRegExp(rule.marker), 'gi')) || []).length;
    const match = pattern.exec(text);
    if (markerHits === 0) return { action: 'absent', next: raw };
    if (markerHits !== 2 || !match) {
        throw new Error(`${rule.marker} 标记重复或损坏，无法自动卸载`);
    }
    const storedHash = match[1];
    const currentBody = match[2].replace(/\r\n/g, '\n');
    if (sha256Hex(currentBody) !== storedHash) {
        throw new Error(`${rule.label} 受管区已被手动修改，拒绝自动卸载`);
    }
    const before = text.slice(0, match.index).replace(/\r?\n$/, '');
    const after = text.slice(match.index + match[0].length).replace(/^\r?\n/, '');
    const merged = before && after ? `${before}\n\n${after}` : (before || after);
    return { action: 'remove', next: bom + (merged ? merged.replace(/\n*$/, '\n') : '') };
}

function writeAtomicWithBackup(target, content, existed) {
    const dir = dirname(target);
    const tmp = join(dir, `.oin-rules-${randomUUID()}.tmp`);
    const bak = `${target}.bak`;
    try {
        writeFileSync(tmp, content, 'utf8');
        if (readUtf8Strict(tmp) !== content) throw new Error(`临时文件回读不一致: ${tmp}`);
        if (existed) copyFileSync(target, bak);
        renameSync(tmp, target);
        if (readUtf8Strict(target) !== content) throw new Error(`写入后回读不一致: ${target}`);
        return existed ? bak : null;
    } finally {
        if (existsSync(tmp)) {
            try { unlinkSync(tmp); } catch { /* 清理临时文件失败不影响主结果 */ }
        }
    }
}

function processAgent(agent, ruleKeys, mode) {
    const report = {
        id: agent.id,
        label: agent.label,
        path: agent.target,
        installed: agent.installed,
        rules: {},
        applied: false,
        backup: null,
        error: null,
    };
    if (!agent.installed) return report;
    try {
        assertRegularPath(agent.target);
        checkOverride(agent);
        const existed = existsSync(agent.target);
        const raw = existed ? readUtf8Strict(agent.target) : '';
        let working = raw;
        let changed = false;

        for (const key of ruleKeys) {
            const rule = RULES[key];
            if (mode === 'uninstall' || mode === 'uninstall-preview') {
                const res = removeRuleFromText(working, rule);
                report.rules[key] = res.action;
                if (res.action === 'remove') {
                    working = res.next;
                    changed = true;
                }
            } else {
                const body = loadRuleBody(rule, agent.prefix);
                const res = planRuleInText(working, rule, body);
                report.rules[key] = res.action;
                if (res.action !== 'current') {
                    working = res.next;
                    changed = true;
                }
            }
        }

        if (changed && agent.maxBytes && Buffer.byteLength(working, 'utf8') > agent.maxBytes) {
            throw new Error(`写入后超过平台单文件上限 (${agent.maxBytes} bytes)，已取消写入`);
        }

        if ((mode === 'apply' || mode === 'uninstall') && changed) {
            report.backup = writeAtomicWithBackup(agent.target, working, existed);
            report.applied = true;
        }
    } catch (err) {
        report.error = err.message;
    }
    return report;
}

const ACTION_TEXT = {
    create: '新建并写入',
    append: '追加区块',
    update: '更新区块',
    current: '已是最新',
    remove: '将卸载区块',
    absent: '未安装',
};

function printReports(reports, mode) {
    console.log('');
    for (const r of reports) {
        if (!r.installed) {
            console.log(`- [${r.label}] 未检测到安装目录 (${dirname(r.path)})`);
            continue;
        }
        const status = Object.entries(r.rules)
            .map(([k, v]) => `${RULES[k].label}=${ACTION_TEXT[v] || v}`)
            .join('，');
        if (r.error) {
            console.log(`- [${r.label}] 跳过：${r.error}`);
            console.log(`  目标：${r.path}`);
        } else {
            const tail = r.applied
                ? (r.backup ? `（已写入，备份：${r.backup}）` : '（已写入）')
                : (mode === 'check' ? '（仅检查，未写入）' : '');
            console.log(`- [${r.label}] ${status}${tail}`);
            console.log(`  目标：${r.path}`);
        }
    }
    console.log('');
}

function parseArgs(argv) {
    const opts = { mode: null, targets: null, rules: ['communication', 'usage'], json: false, help: false };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a === '--check') opts.mode = 'check';
        else if (a === '--apply') opts.mode = 'apply';
        else if (a === '--uninstall') opts.mode = 'uninstall';
        else if (a === '--json') opts.json = true;
        else if (a === '-h' || a === '--help') opts.help = true;
        else if (a === '--target') opts.targets = (argv[++i] || '').split(',').map(s => s.trim()).filter(Boolean);
        else if (a === '--rule') {
            const v = argv[++i];
            if (v === 'all') opts.rules = ['communication', 'usage'];
            else if (RULES[v]) opts.rules = [v];
            else throw new Error(`未知 --rule 参数: ${v}`);
        } else {
            throw new Error(`未知参数: ${a}`);
        }
    }
    return opts;
}

function filterAgents(all, targetIds) {
    if (!targetIds || targetIds.includes('all')) return all;
    const unknown = targetIds.filter(id => !all.some(a => a.id === id));
    if (unknown.length) throw new Error(`未知目标智能体: ${unknown.join(', ')}`);
    return all.filter(a => targetIds.includes(a.id));
}

async function interactive(all) {
    const rl = createInterface({ input: stdin, output: stdout });
    try {
        console.log('=== OIN 全局规则安装工具 ===');
        console.log('已检测到的本机智能体：');
        for (const a of all) {
            console.log(`  ${a.installed ? '[已安装]' : '[未安装]'} ${a.label} -> ${a.target}`);
        }
        const installed = all.filter(a => a.installed);
        if (!installed.length) {
            console.log('\n未检测到 Codex / Claude Code / Antigravity 的配置目录，未执行写入。');
            return 0;
        }
        console.log('\n请选择操作：');
        console.log('  1. 安装/更新到全部已检测智能体（先预览再确认）');
        console.log('  2. 仅检查当前状态（不写入）');
        console.log('  3. 仅安装/更新指定智能体');
        console.log('  4. 从已检测智能体卸载 OIN 受管区块');
        console.log('  0. 退出');
        const choice = (await rl.question('\n请输入编号 [1]: ')).trim() || '1';
        if (choice === '0') return 0;

        const rules = ['communication', 'usage'];
        if (choice === '2') {
            printReports(all.map(a => processAgent(a, rules, 'check')), 'check');
            return 0;
        }

        let selected = installed;
        if (choice === '3') {
            console.log('\n可选择：');
            installed.forEach((a, idx) => console.log(`  ${idx + 1}. ${a.label} (${a.target})`));
            const raw = (await rl.question('输入编号（逗号分隔）: ')).trim();
            const indices = raw.split(',').map(s => Number(s.trim()) - 1).filter(i => i >= 0 && i < installed.length);
            if (!indices.length) { console.log('未选择有效目标，已取消。'); return 0; }
            selected = [...new Set(indices)].map(i => installed[i]);
        }

        if (choice === '4') {
            const preview = selected.map(a => processAgent(a, rules, 'uninstall-preview'));
            printReports(preview, 'check');
            const needChange = preview.some(r => !r.error && Object.values(r.rules).includes('remove'));
            if (!needChange) { console.log('没有需要卸载的受管区块。'); return 0; }
            const ok = (await rl.question('确认卸载上述受管区块？(y/N): ')).trim().toLowerCase();
            if (ok !== 'y') { console.log('已取消。'); return 0; }
            const done = selected.map(a => processAgent(a, rules, 'uninstall'));
            printReports(done, 'uninstall');
            return done.some(r => r.error) ? 1 : 0;
        }

        // 默认 choice === '1' 或 '3'
        const preview = selected.map(a => processAgent(a, rules, 'check'));
        printReports(preview, 'check');
        const needChange = preview.some(r => !r.error && Object.values(r.rules).some(v => v !== 'current'));
        if (!needChange) {
            console.log(preview.some(r => r.error) ? '存在异常项，未执行写入。' : '全部已检测智能体已是最新，无需写入。');
            return preview.some(r => r.error) ? 1 : 0;
        }
        const ok = (await rl.question('确认写入上述变更？(y/N): ')).trim().toLowerCase();
        if (ok !== 'y') { console.log('已取消。'); return 0; }
        const done = selected.map(a => processAgent(a, rules, 'apply'));
        printReports(done, 'apply');
        return done.some(r => r.error) ? 1 : 0;
    } finally {
        rl.close();
    }
}

async function main() {
    const opts = parseArgs(process.argv.slice(2));
    if (opts.help) {
        console.log('用法: node oin-setup/scripts/install-rules.mjs [--check|--apply|--uninstall] [--target codex,claude,antigravity|all] [--rule communication|usage|all] [--json]');
        return;
    }
    const all = detectAgents(buildAgents());
    if (!opts.mode) {
        if (!stdin.isTTY) {
            opts.mode = 'check';
        } else {
            process.exitCode = await interactive(all);
            return;
        }
    }
    const selected = filterAgents(all, opts.targets);
    const reports = selected.map(a => processAgent(a, opts.rules, opts.mode));
    if (opts.json) console.log(JSON.stringify(reports, null, 2));
    else printReports(reports, opts.mode);
    if (reports.some(r => r.error)) process.exitCode = 1;
}

main().catch(err => {
    console.error(`错误：${err.message}`);
    process.exitCode = 1;
});
