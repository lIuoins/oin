// 先验证语法，再按对象层次检查解码后的键，防止 JSON.parse 覆盖重复项。
export function strictJson(text) {
    let data;
    try { data=JSON.parse(text); } catch { throw Error('JSON 格式错误'); }
    const stack=[];
    for (const token of text.matchAll(/"(?:[^"\\]|\\.)*"\s*:?|[{}]/g)) {
        const s=token[0];
        if (s==='{') stack.push(new Set());
        else if (s==='}') stack.pop();
        else if (s.endsWith(':')) {
            const key=JSON.parse(s.slice(0,-1));
            if (stack.at(-1).has(key)) throw Error('JSON 重复键');
            stack.at(-1).add(key);
        }
    }
    return data;
}

export function preference(text) {
    const obj=text===null?{}:strictJson(text);
    if (!obj || typeof obj!=='object' || Array.isArray(obj)) throw Error('配置须为对象');
    for (const [key,value] of Object.entries(obj)) {
        if (!['model','reasoning_effort'].includes(key)) throw Error('未知配置键');
        if (typeof value!=='string' || !value.trim()) throw Error('配置值须为非空字符串');
    }
    return obj;
}
