// Node 18+。以 oin-mode/SKILL.md 技能选择表为唯一来源，同步 README.md 技能列表。
import { snapshot, writeAtomic } from '../oin-setup/scripts/lib/atomic-write.mjs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const args = process.argv.slice(2);
if (args.length > 1 || (args.length === 1 && args[0] !== '--check')) {
    console.error('用法: node scripts/sync-skill-tables.mjs [--check]');
    process.exit(2);
}
const checkOnly = args[0] === '--check';

const modeFile = join(root, 'oin-mode/SKILL.md');
const readmeFile = join(root, 'README.md');
const modeText = snapshot(modeFile);
const readmeText = snapshot(readmeFile);
if (modeText===null || readmeText===null) throw Error('缺少总控或 README');

const headerMatch = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(modeText);
const modeDescLine = headerMatch?.[1].split(/\r?\n/).find(l => l.startsWith('description:'));
const modeSummary = modeDescLine
    ? modeDescLine.replace(/^description:\s*/, '').replace(/^["']|["']$/g, '').split('。')[0].trim()
    : 'OIN 软件与嵌入式工程任务总控';

const choiceSection = modeText.split(/^## 技能选择表\s*$/m)[1]?.split(/^## /m)[0];
if (!choiceSection) {
    console.error('oin-mode/SKILL.md: 缺少 ## 技能选择表');
    process.exit(2);
}

const groups = [];
let current = null;
for (const line of choiceSection.split(/\r?\n/)) {
    const heading = /^### (.+?)\s*$/.exec(line);
    if (heading) {
        const title = heading[1].replace(/（[^）]*）\s*$/, '').trim();
        current = { title, items: [] };
        groups.push(current);
        continue;
    }
    const item = /^\d+\.\s+\[([a-z0-9-]+)\s+·\s+(.+?)\]\(([^)\s]+)\)\s*$/.exec(line.trim());
    if (item && current) {
        const [, name, summary, relUrl] = item;
        const absTarget = resolve(dirname(modeFile), relUrl);
        const repoPath = relative(root, absTarget).replaceAll('\\', '/');
        current.items.push({ name, summary, repoPath });
    }
}

if (!groups.length || groups.every(g => !g.items.length)) {
    console.error('oin-mode/SKILL.md: 技能选择表解析为空');
    process.exit(2);
}

// 统一将 oin-mode 自身置于第一分组（核心管理）首位，避免双份维护。
groups[0].items.unshift({ name: 'oin-mode', summary: modeSummary, repoPath: 'oin-mode/SKILL.md' });

const generatedLines = ['## 技能列表', ''];
for (const group of groups) {
    if (!group.items.length) continue;
    generatedLines.push('### ' + group.title, '', '| 技能 | 用途 |', '|---|---|');
    for (const item of group.items) {
        generatedLines.push(`| [\`$${item.name}\`](${item.repoPath}) | ${item.summary} |`);
    }
    generatedLines.push('');
}

const startMarker = /^## 技能列表\s*$/m.exec(readmeText);
if (!startMarker) {
    console.error('README.md: 缺少 ## 技能列表');
    process.exit(2);
}
const afterStart = readmeText.slice(startMarker.index);
const nextHeadingOffset = afterStart.search(/\n## /);
if (nextHeadingOffset === -1) {
    console.error('README.md: ## 技能列表 之后缺少下一章节');
    process.exit(2);
}
const endIndex = startMarker.index + nextHeadingOffset + 1;
const currentBlock = readmeText.slice(startMarker.index, endIndex);
const newline = currentBlock.includes('\r\n') ? '\r\n' : '\n';
const generatedBlock = generatedLines.join(newline).trimEnd() + newline + newline;

if (currentBlock === generatedBlock) {
    console.log('技能表已同步');
    process.exit(0);
}

if (checkOnly) {
    console.error('README.md 技能列表与 oin-mode/SKILL.md 技能选择表不一致，请运行: node scripts/sync-skill-tables.mjs');
    process.exit(1);
}

const updated = readmeText.slice(0, startMarker.index) + generatedBlock + readmeText.slice(endIndex);
writeAtomic(readmeFile, updated, readmeText);
console.log('已同步 README.md 技能列表（来源：oin-mode/SKILL.md）');
