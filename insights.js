// Local diagnostics. Only derived counters and timestamps may enter history.
const patterns = [
    ['多轮自检', /(?:多轮|反复|重复|逐条|再次|至少.{0,4}次).{0,8}(?:自检|核对|检查|验证|审查)|(?:自检|核对|检查|验证).{0,6}(?:多次|多轮|遍|次)|double.check|verify repeatedly/gi],
    ['重复规划', /(?:重新|反复|多次|再次|重复|从头).{0,8}(?:规划|推演|计划|构思|分析)|(?:plan again|replan)/gi],
    ['多方案比较', /(?:(?:多[种个套条]|[二三四五\d]+[种个套条]).{0,6}(?:方案|分支|可能性|走向|候选|结局)|compare alternatives)/gi],
    ['全历史回顾', /(?:回顾|复盘|重读|回溯|分析).{0,10}(?:全部|所有|完整|整个).{0,6}(?:历史|对话|上下文|聊天|前文)/gi],
    ['内部规划', /(?:在内部|在心中|在脑中|私下|隐式|默默).{0,10}(?:推理|思考|分析|计划|规划|推演)|think step by step/gi],
];

export function scan(messages) {
    const counts = patterns.map(() => 0);
    let scanned = 0;
    for (const m of Array.isArray(messages) ? messages : []) {
        if (!['system','developer'].includes(m?.role)) continue;
        const parts = Array.isArray(m.content) ? m.content.map(p => p?.text) : [m.content];
        for (const text of parts) {
            if (typeof text !== 'string' || !text) continue;
            scanned++;
            patterns.forEach(([, pattern], i) => { counts[i] += text.match(pattern)?.length || 0; });
        }
    }
    const found = counts.flatMap((n,i) => n ? [patterns[i][0] + ' × ' + n] : []);
    return !scanned ? '未找到可检查的系统指令' : found.length ? found.join(' · ') : '未发现常见冲突措辞';
}

const timingFields = [
    ['发出请求','start'], ['收到响应头','headersAt'], ['首个数据块','packetAt'],
    ['首个推理片段','reasoningAt'], ['正文首字','first'], ['酒馆正文出现','displayAt'],
];
export const time = n => Number.isFinite(n) ? n.toFixed(2) + ' s' : '—';
const tokenFormat = new Intl.NumberFormat('en-US');
export function cacheReport(cache, done = true) {
    const input = cache?.input, hit = cache?.hit;
    const valid = n => Number.isSafeInteger(n) && n >= 0;
    const total = valid(input) ? '输入 ' + tokenFormat.format(input) : '';
    if (!valid(hit)) return {label:done ? '接口未返回命中量' : '等待回传', detail:total};
    const label = tokenFormat.format(hit) + ' tokens' + (cache.fromDetails ? '（分项合计）' : '');
    if (!valid(input)) return {label,detail:done ? '缺少输入总量' : '等待输入总量'};
    if (hit > input) return {label,detail:total + ' · 回传数值不一致'};
    const detail = total + ' · 未命中 ' + tokenFormat.format(input - hit);
    if (!input) return {label,detail};
    const percent = 100 * hit / input;
    const rate = percent > 0 && percent < 0.1 ? '<0.1%' : percent < 100 && percent > 99.9 ? '>99.9%'
        : Number(percent.toFixed(1)) + '%';
    return {label,detail,percent,rate};
}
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

export const routes = {standard:'通用模式', google:'谷歌模式', vertex:'Vertex 原生', prompt:'无调低参数', skip:'调低参数未确认'};
export const modes = { low:'轻度压制', soft:'加强压制', prompt:'提示词压制', direct:'直接创作', preset:'仅护预设' };
export const protectionNames = { check:'仅统计', normal:'标准保护', strong:'加强保护' };
export function strategy(row) {
    const target = row.target == null ? '' : ' ' + row.target;
    const expected = row.protect ? ' · ' + (protectionNames[row.protection] || '保护') + ' · ' + (row.words || '仅标签') + (row.words ? ' 字' : '') : '';
    const route = (routes[row.route] || '未知') + (row.hintMissing ? ' · 提示词未确认' : '');
    const channel = row.route === 'vertex' ? route : row.vertex ? 'Vertex ' + route : route;
    return [row.family || '别名',channel,(modes[row.mode] || '') + target].join(' · ')
        + '\n' + (row.stream ? '流式' : '非流式') + expected;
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
