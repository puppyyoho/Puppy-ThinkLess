const timingFields = [
    ['发出请求','start'], ['收到响应头','headersAt'], ['首个数据块','packetAt'],
    ['首个推理片段','reasoningAt'], ['正文首字','first'], ['酒馆正文出现','displayAt'],
];
export const time = n => Number.isFinite(n) ? n.toFixed(2) + ' s' : '—';
export function mountTimings(root) {
    const box = root.querySelector('[data-timing]');
    const fields = timingFields.map(([name,key]) => {
        const entry = document.createElement('div');
        const number = document.createElement('b');
        entry.append(name,number);
        box.append(entry);
        return [key,number];
    });
    return r => {
        for (const [key,el] of fields) el.textContent = time(key === 'start' && r ? 0 : r?.[key]);
    };
}

// Bind to the same request as ST's processor. The first visible .mes_text
// update is a DOM measurement, not a claim about the physical display.
export function observeDisplay(ctx, signal, r, elapsed) {
    const proc = ctx.streamingProcessor;
    const chat = document.querySelector('#chat');
    if (!chat || !signal || proc?.abortController?.signal !== signal || !r.stream) return;
    let wake;
    const observer = new MutationObserver(changes => {
        const node = proc.messageTextDom;
        if (!node?.isConnected || !proc.result?.trim() || !chat.contains(node)) return;
        if (!changes.some(c => c.target === node || node.contains(c.target))) return;
        const text = node.innerText?.trim();
        if (!text || text === '...' || text === '…' || !node.getClientRects().length) return;
        r.displayAt = elapsed();
        observer.disconnect();
        wake?.();
    });
    observer.observe(chat,{subtree:true,childList:true,characterData:true});
    return async () => {
        if (r.displayAt == null && r.first != null && !signal.aborted && !r.error && !r.failure) {
            // A buffered stream may finish before the first DOM update.
            await new Promise(resolve => {
                const timeout = setTimeout(resolve, 1000);
                wake = () => { clearTimeout(timeout); resolve(); };
            });
        }
        observer.disconnect();
    };
}

export function presetCheck(r, done) {
    if (!r.protect) return '';
    const goal = r.words ? ' / ' + r.words : '';
    const measured = r.chars == null ? '' : (r.sections > 1 ? r.sections + ' 段合计 ' : '') + r.chars + goal + ' 字 · ';
    const issue = r.finish === 'length' ? '触及输出上限，可能截断'
        : r.statsLost && !r.localDone ? '统计不完整，无法核对'
        : r.error || r.failure || r.unconfirmed || r.resumeState || r.finish === 'content_filter' ? '回复未确认完整'
        : r.ambiguous ? '匹配多个标签，请手动指定'
        : r.malformed ? '标签嵌套异常'
        : r.chars == null ? (done ? '未识别指定标签，无法核对' : '等待指定标签')
        : !r.closed ? (done ? '缺少闭合标签' : '写入中')
        : !r.chars ? '预设段落为空' : r.chars < r.words ? '还差 ' + (r.words - r.chars) + ' 字'
        : r.words ? '字数达标，标签已闭合' : '标签已闭合';
    return '预设记录 ' + measured + issue;
}

export const channelName = row => row.tauri ? 'TT 酒馆' : row.vertex ? 'Vertex AI' : row.openai ? 'OpenAI' : row.openrouter ? 'OpenRouter' : 'OpenAI 兼容';
export const routes = {observe:'未修改请求', openai:'OpenAI', openrouter:'OpenRouter', standard:'通用模式', google:'谷歌模式', vertex:'Vertex 原生', prompt:'无调低参数', skip:'调低参数未确认'};
export const modes = { observe:'仅统计', params:'纯参数压制', low:'轻度压制', soft:'加强压制', prompt:'提示词压制', direct:'直接创作', preset:'仅护预设' };
export function routeText(row, delivery=true) {
    const route = Object.hasOwn(routes,row.route) ? routes[row.route] : '未知';
    if (!['standard','google','openrouter','openai','vertex'].includes(row.route)) return route;
    const level=row.effort==='minimal' ? 'MINIMAL' : 'LOW';
    const status=row.nativeForward ? '参数已写入' : row.forwardSkipped ? '后端参数未匹配' : row.forwarded===true ? '后端已转发' : '转发未确认';
    return route+' '+level+(delivery?' · '+status:'');
}
export const protectionNames = { check:'仅统计', normal:'标准保护', strong:'加强保护', full:'完整保护' };

// Only report on a measured, unambiguous visible section. The caller supplies
// the final response status so truncated replies cannot be counted as passing.
export function fullReport(r, status) {
    if (!r.protect || r.protection !== 'full' || r.ambiguous || r.malformed || r.chars == null) return null;
    const amount = (r.sections > 1 ? r.sections + ' 段合计 ' : '') + r.chars + (r.words ? ' / ' + r.words : '') + ' 字';
    const percent = r.words > 0 ? Math.min(100, Math.floor(1000 * r.chars / r.words) / 10) : null;
    const closed = r.closed ? '标签已闭合' : '缺少闭合标签';
    const result = status !== '已完成' ? (status === '达到输出上限' ? '可能截断' : '回复未确认完整')
        : !r.chars ? '段落为空' : r.chars < r.words ? '还差 ' + (r.words - r.chars) + ' 字'
        : r.words ? '字数达标' : '';
    return {amount, percent, detail:[closed, result].filter(Boolean).join(' · '),
        passed:status === '已完成' && !!r.closed && r.chars > 0 && r.chars >= r.words};
}
export function strategy(row) {
    if (row.mode === 'observe') {
        return channelName(row) + ' · ' + modes.observe + '\n' + (row.stream ? '流式' : '非流式');
    }
    const target = row.target == null ? '' : ' ' + row.target;
    const expected = row.protect ? ' · ' + (protectionNames[row.protection] || '保护') + ' · ' + (row.words || '仅标签') + (row.words ? ' 字' : '') : '';
    const route = routeText(row,false) + (row.hintMissing ? ' · 提示词未确认' : '');
    const channel = row.route === 'vertex' ? route : row.vertex ? 'Vertex ' + route
        : row.openai && row.route !== 'openai' ? 'OpenAI ' + route
        : row.openrouter && row.route !== 'openrouter' ? 'OpenRouter ' + route : route;
    return [row.family || '别名',channel,(modes[row.mode] || '') + target].join(' · ')
        + '\n' + (row.stream ? '流式' : '非流式') + expected + (row.composition ? ' · 内置思维链锁' : '');
}
function median(values) {
    const a = values.filter(Number.isFinite).sort((x,y)=>x-y);
    const mid = Math.floor(a.length / 2);
    return a.length ? (a[mid] + a[Math.floor((a.length - 1) / 2)]) / 2 : null;
}
export function groups(rows) {
    const map = new Map();
    for (const row of rows) {
        const name = strategy(row);
        if (!map.has(name)) map.set(name, []);
        map.get(name).push(row);
    }
    return [...map].map(([name, items]) => {
        const good = items.filter(i => i.status === '已完成');
        const first = good.map(i => i.first).filter(Number.isFinite);
        const exact = good.map(i => i.thoughts).filter(Number.isFinite);
        const checked = items.filter(i => i.protect && i.words > 0);
        const pass = checked.filter(i => i.status === '已完成' && i.closed && !i.malformed && i.chars >= i.words);
        return {name, total:items.length, ok:good.length, first:median(first), firstN:first.length,
            thoughts:median(exact), exactN:exact.length, pass:pass.length, checked:checked.length};
    });
}
export function renderComparison(box, rows) {
    box.replaceChildren();
    for (const g of groups(rows)) {
        const item = document.createElement('article');
        const title = document.createElement('b');
        const [name,conditions] = g.name.split('\n');
        title.textContent = name;
        const settings = document.createElement('small');
        settings.textContent = conditions + ' · 完成 ' + g.ok + '/' + g.total;
        const metric = document.createElement('small');
        metric.textContent = '首字 ' + time(g.first) + '（' + g.firstN + '） · 思考 ' + (g.thoughts ?? '—') + ' T（' + g.exactN + '）';
        const result = document.createElement('small');
        const rate = g.checked ? Math.round(100 * g.pass / g.checked) + '%（' + g.pass + '/' + g.checked + '）' : '—';
        result.textContent = '预设达标 ' + rate;
        item.append(title,settings,metric,result);
        box.append(item);
    }
}
