import { presetParts, withPresetMinimum } from './core.js?v=2.2.0-beta.3';

// Only small excerpts for the current review. Do not pass them to history.
const patterns = [
    ['栏目精简', /(?:创作记录|思维链|剧情分析|角色分析|可见分析)[^。！？；\n]{0,10}?(?:尽量简短|精简|从简|简写|一句话|一笔带过|点到为止|简要概括)|(?:仅|只)(?:允许|需|能)?(?:输出|展示|保留)正文/g,
        '这条要求可能让可见栏目缩短或被省略。', '若只想精简正文，可以写成“正文语言简练，其他栏目按原格式展开”。'],
    ['多轮自检', /(?:多轮|反复|重复|逐条|再次|至少.{0,4}次).{0,8}?(?:自检|核对|检查|验证|审查)|(?:自检|核对|检查|验证).{0,6}?(?:多次|多轮|遍|次)|double.check|verify repeatedly/gi,
        '反复核对可能延长正文首字的等待时间。', '保留最重要的检查项，把重复核对合并为一次。'],
    ['重复规划', /(?:重新|反复|多次|再次|重复|从头).{0,8}?(?:规划|推演|计划|构思|分析)|(?:plan again|replan)/gi,
        '要求从头构思可能让模型重复处理已有情节。', '可以限定为“只在情节出现矛盾时调整后续安排”。'],
    ['多方案比较', /(?:(?:多[种个套条]|[二三四五\d]+[种个套条]).{0,6}?(?:方案|分支|可能性|走向|候选|结局)|compare alternatives)/gi,
        '同时构思多个分支可能增加生成耗时。', '若只需要一个走向，可以只保留最符合人物设定的一种。'],
    ['全历史回顾', /(?:回顾|复盘|重读|回溯|分析).{0,10}?(?:全部|所有|完整|整个).{0,6}?(?:历史|对话|上下文|聊天|前文)/gi,
        '聊天越长，逐轮回顾的范围越大。', '可以改为只回顾与当前场景有关的事件。'],
    ['内部规划', /(?:在内部|在心中|在脑中|私下|隐式|默默).{0,10}?(?:推理|思考|分析|计划|规划|推演)|think step by step/gi,
        '这条要求可能增加生成前的准备时间。', '先确认这句话指模型还是角色。描写角色心理的内容通常可以保留。'],
];

function excerpt({role,message,part,text}, index, length) {
    const line = 1 + (text.slice(0,index).match(/\r\n?|\n/g)?.length || 0);
    const where = (role === 'developer' ? '开发者' : '系统') + ' · 消息 ' + message
        + (part ? ' · 片段 ' + part : '') + ' · 第 ' + line + ' 行';
    const left = text.slice(Math.max(0,index-48),index).split(/[\r\n。！？；]/).pop();
    const right = text.slice(index+length,index+length+49).split(/[\r\n。！？；]/)[0];
    const hit = text.slice(index,index+length);
    const nearby = text.slice(Math.max(0,index-150),index+length+150);
    if (/api[_ -]?key|authorization|bearer\s|sk-[\w-]{8,}|密码|密钥|token\s*[:=]|https?:\/\//i.test(nearby)) {
        return {where, before:'',hit:'已隐藏敏感片段',after:''};
    }
    return {where, before:(left.length>36?'…':'')+left.slice(-36).trimStart(),
        hit, after:right.slice(0,36).trimEnd()+(right.length>36?'…':'')};
}

export function reviewPreset(messages, settings) {
    const sources = {};
    const effective = settings && withPresetMinimum(settings,messages,sources);
    const groups = patterns.map(([name,,impact,tip])=>({name,impact,tip,count:0,samples:[]}));
    let scanned = false;
    for (const part of presetParts(messages)) {
        if (!part.text || !part.text.trim()) continue;
        scanned = true;
        patterns.forEach(([,pattern],i)=>{
            for (const match of part.text.matchAll(pattern)) {
                const before = part.text.slice(Math.max(0,match.index-16),match.index);
                if (/(?:无需|不必|避免|禁止|不要|不得|不再|无需再|do not|never)\s*(?:进行|要求)?\s*$/i.test(before)
                    || /(?:不要|不得|避免|不宜|禁止|不必|无需)(?:再|过于|过度)?(?:精简|简写|从简|一句话|一笔带过|点到为止|简要概括)/.test(match[0])) continue;
                const group = groups[i];
                group.count++;
                if (group.samples.length < 5) group.samples.push(excerpt(part,match.index,match[0].length));
            }
        });
    }
    const findings = groups.filter(g=>g.count);
    if (sources.contradiction || sources.belowGoal) {
        const locations = sources.contradiction ? [sources.min,sources.max] : [sources.max];
        const impact = sources.contradiction
            ? '预设下限 ' + sources.lower + ' 字高于另一处的上限 ' + sources.upper + ' 字。'
            : '预设上限 ' + sources.upper + ' 字低于面板目标 ' + settings.words + ' 字。';
        const result = !effective.words ? '本轮未追加字数目标。' : effective.protection === 'check'
            ? '本轮仅统计，不追加篇幅要求。' : '本轮目标为 ' + effective.words + ' 字。';
        const tip = sources.contradiction ? '先确认这两处是否指同一栏目，再统一字数范围。'
            : '想写得更长，可以调高预设中的字数上限。';
        findings.unshift({name:'篇幅冲突', impact:impact+result, tip,
            count:locations.length, samples:locations.map(loc=>excerpt(loc,loc.index,loc.length))});
    }
    const summary = !scanned ? '未找到可检查的系统指令' : findings.length
        ? findings.map(g=>g.name+' × '+g.count).join(' · ') : '未发现常见冲突措辞';
    return {effective,findings,summary};
}

export function scan(messages) {
    return reviewPreset(messages).summary;
}

export function renderReview(box, {findings,summary}) {
    box.replaceChildren();
    if (!findings.length) { box.textContent = summary; return; }
    const node = (tag,text) => {
        const el = document.createElement(tag);
        if (text) el.textContent = text;
        return el;
    };
    findings.forEach((group,i)=>{
        const article=node('article');
        const toggle=node('button',group.name);
        toggle.type='button';
        const body=node('div');
        body.id='pt-finding-'+i;
        const badge=node('span',group.count+' 处');
        toggle.append(badge);
        toggle.setAttribute('aria-controls',body.id);
        toggle.setAttribute('aria-expanded','false');
        body.hidden=true;
        for (const sample of group.samples) {
            const snippet=node('div');
            snippet.className='excerpt';
            snippet.append(node('small',sample.where),sample.before,node('mark',sample.hit),sample.after);
            body.append(snippet);
        }
        if (group.count>group.samples.length) body.append(node('small','仅展示前 '+group.samples.length+' 处'));
        for (const [title,copy] of [['影响',group.impact],['建议',group.tip]]) {
            const line=node('div');
            line.append(node('b',title),copy);
            body.append(line);
        }
        toggle.onclick=()=>{
            body.hidden=!body.hidden;
            toggle.setAttribute('aria-expanded',String(!body.hidden));
            if (!body.hidden) article.scrollIntoView({block:'nearest'});
        };
        article.append(toggle,body);
        box.append(article);
    });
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
