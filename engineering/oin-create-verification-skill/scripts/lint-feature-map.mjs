import {readFileSync,readdirSync,lstatSync} from 'node:fs';
import {join} from 'node:path';

function visible(source) {
    let fence;
    return source.replace(/^\uFEFF/,'').split(/\r?\n/).map(line=>{
        const marker = /^ {0,3}(\x60{3,}|~{3,})(.*)$/.exec(line);
        if (fence) {
            if (marker && marker[1].startsWith(fence) && !marker[2].trim()) fence = null;
            return '';
        }
        if (marker) { fence = marker[1]; return '[代码]'; }
        return line;
    }).join('\n').replace(/<!--[\s\S]*?-->/g,'');
}
function inspect(file,body) {
    const h = [...body.matchAll(/^ {0,3}(#{1,2})[ \t]+(.+)$/gm)];
    if (h.filter(m=>m[1]==='#').length!==1 || h[0]?.[1]!=='#' || body.slice(0,h[0].index).trim() || !h[0][2].trim())
        fail(file,'须以唯一一级标题开头');
    const labels = h.slice(1).map(m=>m[2].trim());
    if (labels.length!==4 || labels[0]!=='子功能' || labels[1]!=='用户入口' ||
        !/^使用\s*\S.*操作$/.test(labels[2]) || /工具名|占位|TODO|<.*>/.test(labels[2]) || labels[3]!=='注意事项')
        fail(file,'检查四个章节、顺序和实际工具名');
    for (const [i,m] of h.entries()) {
        const section = body.slice(m.index+m[0].length,h[i+1]?.index).trim();
        if (!section || /^(TODO|待补充|待填写)$/i.test(section)) fail(file,'缺少概述或章节为空 '+m[2]);
    }
}
function fail(file,msg) { console.error(file+' '+msg); process.exitCode=1; }

try {
    const dir = process.argv[2];
    if (process.argv.length!==3 || lstatSync(dir).isSymbolicLink()) throw Error('用法: node lint-feature-map.mjs features目录（非链接）');
    const files = new Set(readdirSync(dir,{withFileTypes:true}).filter(e=>e.isFile() && /\.md$/i.test(e.name)).map(e=>e.name));
    if (!files.delete('README.md')) throw Error('缺少 README.md');
    const read = file => visible(readFileSync(join(dir,file),'utf8'));
    const index = read('README.md');
    // 有专门的功能节时以其中的链接为准，否则只识别具有功能章节的文件。
    const sections = index.split(/(?=^##[ \t]+)/m);
    const features = sections.filter(s=>/^##[ \t]+(?:功能|功能列表|功能索引|功能清单)\s*$/m.test(s));
    const linked = new Set();
    const candidates = new Map();
    for (const file of files) {
        const body = read(file);
        if (/^##[ \t]+(?:子功能|用户入口|使用.+操作)\s*$/m.test(body)) candidates.set(file,body);
    }
    const scope = features.length ? features.join('\n') : index;
    for (const [,url] of scope.matchAll(/(?<!!)\[[^\]]*\]\(([^)\s]+)\)/g)) {
        if (/^[a-z]+:|^#/i.test(url)) continue;
        const file = decodeURIComponent(url.split(/[?#]/)[0]).replace(/^\.\//,'');
        if (!/\.md$/i.test(file) || file==='README.md') continue;
        if (/[\\/]/.test(file)) {
            console.warn('请人工核对子目录或外部文档 '+file);
            continue;
        }
        if (!files.has(file)) fail('README.md','无效功能链接 '+file);
        else if (features.length || candidates.has(file)) linked.add(file);
    }
    if (!linked.size) {
        if (features.length || !files.size) fail('README.md','没有已索引功能');
        else console.warn('未识别到功能文档，请人工核对索引');
    }
    for (const file of candidates.keys())
        if (!linked.has(file)) console.warn(file+' 疑似功能未被索引引用，请复核');
    for (const file of linked) inspect(file,candidates.get(file) ?? read(file));
    if (!process.exitCode && linked.size) console.log('结构通过，功能文件 '+linked.size);
} catch(e) { console.error(e.message); process.exitCode=2; }
