#!/usr/bin/env node
// Node 18+。统一管理 Codex / Claude Code / Antigravity 的全局 OIN 规则受管区块。
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { assertRegularPath, writeAtomic } from './lib/atomic-write.mjs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { fileURLToPath } from 'node:url';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const utf8Decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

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

function findRule(text, rule) {
    const pattern = new RegExp(
        `^<!-- ${escapeRegExp(rule.marker)} sha256=([A-F0-9]{64})(?: sep=([012]))? -->\\r?\\n([\\s\\S]*?)\\r?\\n<!-- \\/${escapeRegExp(rule.marker)} -->(?=\\r?$)`,
        'm'
    );
    const markerHits = (text.match(new RegExp(escapeRegExp(rule.marker), 'gi')) || []).length;
    return { markerHits, match: pattern.exec(text) };
}

function planRuleInText(raw, rule, body) {
    const bom = raw.startsWith('\uFEFF') ? '\uFEFF' : '';
    const text = raw.slice(bom.length);
    const nl = text.includes('\r\n') ? '\r\n' : '\n';
    const hash = sha256Hex(body);
    const end = `<!-- /${rule.marker} -->`;
    const { markerHits, match } = findRule(text, rule);
    const separators = !text ? 0 : text.endsWith('\n') ? 1 : 2;
    const metadata = match && !match[2] ? '' : ` sep=${match?.[2] ?? separators}`;
    const block = `<!-- ${rule.marker} sha256=${hash}${metadata} -->\n${body}\n${end}`.replaceAll('\n', nl);
    if (markerHits === 0) {
        const normalizedBody = body.replaceAll('\n', nl);
        if (text.includes(normalizedBody)) {
            throw new Error(`已存在未受管的 ${rule.label} 文本，请先人工核对`);
        }
        const action = raw.length === 0 ? 'create' : 'append';
        const sep = nl.repeat(separators);
        return { action, next: raw + sep + block + nl, block, match: null };
    }
    if (markerHits !== 2 || !match) {
        throw new Error(`${rule.marker} 标记重复或损坏，请先人工核对`);
    }
    const storedHash = match[1];
    const currentBody = match[3].replace(/\r\n/g, '\n');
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
    const { markerHits, match } = findRule(text, rule);
    if (markerHits === 0) return { action: 'absent', next: raw };
    if (markerHits !== 2 || !match) {
        throw new Error(`${rule.marker} 标记重复或损坏，无法自动卸载`);
    }
    const storedHash = match[1];
    const currentBody = match[3].replace(/\r\n/g, '\n');
    if (sha256Hex(currentBody) !== storedHash) {
        throw new Error(`${rule.label} 受管区已被手动修改，拒绝自动卸载`);
    }
    let before = text.slice(0, match.index);
    let after = text.slice(match.index + match[0].length).replace(/^\r?\n/, '');
    // 旧版未记录分隔符，只移除可辨认的一个空行。
    if (match[2] === undefined) {
        before = before.replace(/(\r?\n)\r?\n$/, '$1');
        if (!before) after = after.replace(/^\r?\n(?=<!-- OIN:(?:communication|usage) sha256=)/, '');
    } else {
        const nl = match[0].includes('\r\n') ? '\r\n' : '\n';
        const sep = nl.repeat(Number(match[2]));
        // 连续安装时，后一块接管首块与正文之间的分隔符。
        const adjacent = /^(?:\r?\n)(<!-- OIN:(?:communication|usage) sha256=[A-F0-9]{64} sep=)1 -->/;
        if (adjacent.test(after)) {
            after = after.replace(adjacent, (_, prefix) => prefix + match[2] + ' -->');
        } else if (sep && before.endsWith(sep)) {
            before = before.slice(0, -sep.length);
            if (before && after && !before.endsWith('\n') && !/^\r?\n/.test(after)) before += nl;
        }
    }
    return { action: 'remove', next: bom + before + after };
}

function processAgent(agent, ruleKeys, mode) {
    const report = {
        id: agent.id,
        label: agent.label,
        path: agent.target,
        installed: agent.installed,
        rules: {},
        applied: false,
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
            writeAtomic(agent.target, working, existed ? raw : null);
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
                ? '（已写入）'
                : (mode === 'check' ? '（仅检查，未写入）' : '');
            console.log(`- [${r.label}] ${status}${tail}`);
            console.log(`  目标：${r.path}`);
        }
    }
    console.log('');
}

function parseArgs(argv) {
    const opts = { mode: null, targets: null, rules: ['communication', 'usage'], json: false, help: false };
    const seen = new Set();
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i] === '-h' ? '--help' : argv[i];
        if (seen.has(a)) throw new Error('重复参数: ' + a);
        seen.add(a);
        if (['--check', '--apply', '--uninstall'].includes(a)) {
            if (opts.mode) throw new Error('操作模式互斥');
            opts.mode = a.slice(2);
        } else if (a === '--json') opts.json = true;
        else if (a === '--help') opts.help = true;
        else if (a === '--target' || a === '--rule') {
            const v = argv[++i];
            if (!v?.trim() || v.startsWith('-')) throw new Error(a + ' 缺少参数值');
            if (a === '--target') {
                const ids = v.split(',').map(s => s.trim());
                if (ids.some(id => !id) || new Set(ids).size !== ids.length || (ids.includes('all') && ids.length > 1)) {
                    throw new Error('无效 --target 参数: ' + v);
                }
                opts.targets = ids;
            } else if (v !== 'all') {
                if (!Object.hasOwn(RULES, v)) throw new Error('未知 --rule 参数: ' + v);
                opts.rules = [v];
            }
        } else throw new Error('未知参数: ' + a);
    }
    return opts;
}

function filterAgents(all, targetIds) {
    if (!targetIds || targetIds.includes('all')) return all;
    const unknown = targetIds.filter(id => !all.some(a => a.id === id));
    if (unknown.length) throw new Error(`未知目标智能体: ${unknown.join(', ')}`);
    return all.filter(a => targetIds.includes(a.id));
}

async function interactive(all, rules) {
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

        if (!['1', '2', '3', '4'].includes(choice)) throw new Error('无效操作编号');
        if (choice === '2') {
            const reports = all.map(a => processAgent(a, rules, 'check'));
            printReports(reports, 'check');
            return reports.some(r => r.error) ? 1 : 0;
        }

        let selected = installed;
        if (choice === '3') {
            console.log('\n可选择：');
            installed.forEach((a, idx) => console.log(`  ${idx + 1}. ${a.label} (${a.target})`));
            const raw = (await rl.question('输入编号（逗号分隔）: ')).trim();
            const indices = raw.split(',').map(s => Number(s.trim()) - 1);
            if (indices.some(i => !Number.isInteger(i) || i < 0 || i >= installed.length) || new Set(indices).size !== indices.length) {
                throw new Error('目标编号无效或重复');
            }
            selected = indices.map(i => installed[i]);
        }

        if (choice === '4') {
            const preview = selected.map(a => processAgent(a, rules, 'uninstall-preview'));
            printReports(preview, 'check');
            if (preview.some(r => r.error)) return 1;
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
    const agents = filterAgents(buildAgents(), opts.targets);
    if (opts.help) {
        console.log('用法: node oin-setup/scripts/install-rules.mjs [--check|--apply|--uninstall] [--target codex,claude,antigravity|all] [--rule communication|usage|all] [--json]');
        return;
    }
    const selected = detectAgents(agents);
    if (!opts.mode) {
        if (!stdin.isTTY) {
            opts.mode = 'check';
        } else {
            process.exitCode = await interactive(selected, opts.rules);
            return;
        }
    }
    const reports = selected.map(a => processAgent(a, opts.rules, opts.mode));
    if (opts.json) console.log(JSON.stringify(reports, null, 2));
    else printReports(reports, opts.mode);
    if (reports.some(r => r.error)) process.exitCode = 1;
}

main().catch(err => {
    console.error(`错误：${err.message}`);
    process.exitCode = 1;
});
