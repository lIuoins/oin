import { preference, strictJson } from './strict-json.mjs';

function requireThat(ok,msg) { if (!ok) throw Error(msg); }
function validatePair(next,o,readModels) {
    if (!Object.keys(next).length) return;
    requireThat(o.models==='-','非空偏好需 --models - 从标准输入读取本次模型清单');
    const models=strictJson(readModels());
    const model=next.model??o.inherited;
    requireThat(model && Array.isArray(models),'无法确定继承模型或模型清单');
    const hits=models.filter(m=>m?.id===model);
    requireThat(hits.length===1 && Array.isArray(hits[0].efforts),'模型未知或清单异常');
    if (next.reasoning_effort) requireThat(hits[0].efforts.includes(next.reasoning_effort),
        '强度不兼容，可选 '+hits[0].efforts.join('、')+'，请明确选择或恢复默认');
}

export function planPreference(old,op,o,readModels) {
    const next=preference(old);
    const previous=JSON.stringify(next);
    if (op==='set') {
        requireThat(o.model || o.effort,'请指定模型或强度');
        if (o.model) next.model=o.model;
        if (o.effort) next.reasoning_effort=o.effort;
    } else if (op==='reset') {
        requireThat(!o.field || ['model','reasoning_effort'].includes(o.field),'无效重置字段');
        for (const key of Object.keys(next)) if (!o.field || key===o.field) delete next[key];
    }
    validatePair(next,o,readModels);
    return {next,changed:JSON.stringify(next)!==previous};
}
