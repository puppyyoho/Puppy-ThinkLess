import { phase, fragmentEstimate } from './core.js?v=1.5.0';

const key = 'puppyThinkLess.stats.v1';
const limit = 50;
const names = { low:'仅调低', soft:'调低＋目标', prompt:'仅目标' };
const sec = n => n == null ? '—' : n.toFixed(1) + 's';

// Never spread a request or response into storage. Save only explicit metrics.
export function snapshot(r, duration) {
    return {
        id: r.id, at: r.at, mode: r.mode, vertex: !!r.vertex, status: phase(r, true),
        family: ['Neon','Carbon'].includes(r.family) ? r.family : undefined,
        target: r.target, thoughts: r.thoughts, total: r.total, candidates: r.candidates,
        fragmentEstimate: fragmentEstimate(r),
        first: r.first, reasoningAt: r.reasoningAt, duration,
        words: r.words, chars: r.chars, closed: !!r.closed,
    };
}

export function historyPanel(root, onDelete) {
    const find = s => root.querySelector(s);
    const list = find('[data-list]');
    const opener = find('[data-history]');
    const clear = find('[data-clear]');
    const note = find('[data-memory]');
    const card = find('#puppy-panel');
    let cache = [];
    let persistent = true;
    let confirmTimer;

    function read() {
        if (!persistent) return cache;
        try {
            const saved = JSON.parse(localStorage.getItem(key) || '[]');
            if (Array.isArray(saved)) cache = saved.filter(x => x && typeof x.id === 'string' && Number.isFinite(x.duration)).slice(0, limit);
        } catch { persistent = false; }
        return cache;
    }
    function disarm() {
        clearTimeout(confirmTimer);
        confirmTimer = null;
        clear.textContent = '清空记录';
    }
    function render() {
        const rows = read();
        disarm();
        opener.textContent = '记录 · ' + rows.length;
        clear.disabled = !rows.length;
        note.textContent = !persistent ? '本地存储不可用，仅保留本页记录' :
            rows.length ? '本浏览器最近 50 条 · 不保存聊天原文' : '暂无记录，生成结束后自动保存';
        list.replaceChildren();
        for (const row of rows) {
            const item = document.createElement('article');
            const date = new Date(row.at);
            const time = date.toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
            const line = document.createElement('div');
            line.className = 'line';
            const title = document.createElement('b');
            title.textContent = time + (row.vertex ? ' · Vertex' : ' · OpenAI 兼容');
            const remove = document.createElement('button');
            remove.textContent = '删除';
            remove.setAttribute('aria-label','删除 ' + time + ' 的记录');
            remove.onclick = () => {
                write(read().filter(x=>x.id !== row.id));
                onDelete(row.id);
            };
            line.append(title, remove);
            const stat = document.createElement('div');
            const usage = row.thoughts == null && row.fragmentEstimate != null
                ? '回传片段估算 ≈ ' + row.fragmentEstimate
                : '思考 ' + (row.thoughts ?? '—') + (row.target == null ? '' : ' / ' + row.target);
            stat.textContent = usage + ' tokens · ' + (names[row.mode] || '') + ' · ' + row.status;
            const metrics = document.createElement('small');
            metrics.textContent = '首个推理 ' + sec(row.reasoningAt) + ' · 首字 ' + sec(row.first) + ' · 总计 ' + sec(row.duration);
            const extra = document.createElement('small');
            const parts = [];
            if (row.family) parts.push(row.family);
            if (row.total != null) parts.push('输出总计 ' + row.total + ' tokens');
            if (row.candidates != null) parts.push('候选输出 ' + row.candidates + ' tokens');
            if (row.words) parts.push('预设 ' + (row.chars ?? '—') + ' / ' + row.words + ' 字' + (row.chars != null && !row.closed ? '（未闭合）' : ''));
            extra.textContent = parts.join(' · ');
            item.append(line,stat,metrics,extra);
            list.append(item);
        }
    }
    function write(rows) {
        cache = rows.slice(0, limit);
        try {
            if (cache.length) localStorage.setItem(key, JSON.stringify(cache));
            else localStorage.removeItem(key);
        } catch { persistent = false; }
        render();
    }
    function show(open) {
        find('main').hidden = open;
        find('[data-archive]').hidden = !open;
        if (open) render();
        else disarm();
        card.scrollTop = 0;
    }
    opener.onclick = () => show(true);
    find('[data-back]').onclick = () => show(false);
    clear.onclick = () => {
        if (confirmTimer) {
            write([]);
            onDelete(null);
        } else {
            clear.textContent = '再次点击清空';
            confirmTimer = setTimeout(disarm, 4000);
        }
    };
    window.addEventListener('storage', event => { if (event.key === key || !event.key) render(); });
    render();
    return row => write([row,...read().filter(x => x.id !== row.id)].sort((a,b)=>b.at-a.at));
}
