import { yaml } from '/lib.js';
import { defaults, matches, prepare, instruction, readUsage, phase, compare } from './core.js?v=1.1.0';

const ctx = SillyTavern.getContext();
const key = 'puppyThinkLess';
const s = ctx.extensionSettings[key] = { ...defaults, ...ctx.extensionSettings[key] };
const panel = document.createElement('div');
panel.id = 'puppy-thinkless';
panel.className = 'inline-drawer';
panel.innerHTML = `
<div class="inline-drawer-toggle inline-drawer-header">
  <b><i class="fa-solid fa-paw"></i> Puppy ThinkLess</b>
  <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
</div>
<div class="inline-drawer-content">
 <div class="pt-body">
  <div class="pt-top"><strong>原生思考</strong><span data-badge></span></div>
  <label>工作模式
   <select class="text_pole" data-k="mode">
    <option value="off">关闭 · 使用酒馆原设置</option>
    <option value="low">仅调低 · 原样保留预设</option>
    <option value="soft">调低 + Token 软目标</option>
    <option value="prompt">仅软目标 · 兼容模式</option>
   </select>
  </label>
  <div data-soft>
   <div class="pt-top"><label for="pt-count">原生思考软目标</label>
   <input id="pt-count" class="text_pole" type="number" min="1" max="8192" step="1" data-k="budget"></div>
   <div class="pt-nums">${[32,64,128,256].map(n => '<button type="button" data-n="'+n+'">'+n+'</button>').join('')}</div>
   <small>只通过提示词提出目标。实际用量可能更高。</small>
  </div>
  <label data-keep class="checkbox_label"><input type="checkbox" data-k="preserve">强调完整保留预设格式与篇幅</label>
  <section class="pt-log">
   <div class="pt-top"><strong>原生思考统计</strong><span data-phase role="status"></span></div>
   <small data-status></small>
   <div data-report hidden>
    <div class="pt-top pt-counts"><b data-stats></b><span data-result></span></div>
    <div data-track hidden><div data-bar></div></div>
    <div class="pt-times">
     <div>首个推理片段<b data-reason></b></div>
     <div>正文首字<b data-first></b></div>
     <div>总耗时<b data-time></b></div>
    </div>
    <small data-extra></small>
   </div>
  </section>
  <label class="checkbox_label" data-option><input type="checkbox" data-k="usage">流式请求附加用量统计</label>
  <details><summary>适用模型与统计设置</summary>
   <small>仅用于自定义 OpenAI 兼容接口。自动匹配 Gemini 4 Neon，支持渠道前缀。</small>
   <label>额外匹配一个模型 ID
     <input type="text" class="text_pole" placeholder="可选，完整名称" data-k="alias" autocomplete="off">
   </label>
   <label class="checkbox_label"><input type="checkbox" data-k="monitor">本地读取返回的用量</label>
   <small>若中转不支持 include_usage，请关闭流式用量。等待耗时包含网络和排队，无法单独测出模型内部推理时长。</small>
  </details>
 </div>
</div>`;
const $p = selector => panel.querySelector(selector);
function sync() {
    const soft = Boolean(instruction(s));
    $p('[data-soft]').hidden = !soft;
    $p('[data-keep]').hidden = !soft;
    $p('[data-option]').hidden = !s.monitor || s.mode === 'off';
    $p('[data-badge]').textContent = ({off:'已关闭', low:'LOW', soft:'LOW + '+s.budget, prompt:'目标 '+s.budget})[s.mode];
    for (const field of panel.querySelectorAll('[data-k]')) {
        if (field.type === 'checkbox') field.checked = s[field.dataset.k];
        else field.value = s[field.dataset.k];
    }
    $p('[data-k="usage"]').disabled = !s.monitor || s.mode === 'off';
    for (const btn of panel.querySelectorAll('[data-n]')) btn.setAttribute('aria-pressed', String(+btn.dataset.n === s.budget));
}
let generation = 0;
let timer;
function reset() {
    generation++;
    clearInterval(timer);
    $p('[data-report]').hidden = true;
    $p('[data-phase]').textContent = s.mode === 'off' ? '已关闭' : s.monitor ? '等待请求' : '统计已关闭';
    $p('[data-status]').textContent = '';
}
function changed() {
    if (!s.monitor) s.usage = false;
    sync();
    reset();
    ctx.saveSettingsDebounced();
}
panel.addEventListener('change', e => {
    const field = e.target;
    const k = field.dataset.k;
    if (!Object.hasOwn(defaults, k)) return;
    s[k] = field.type === 'checkbox' ? field.checked : field.value.trim();
    if (k === 'budget') s.budget = Math.max(1, Math.min(8192, Math.round(+s.budget || 64)));
    changed();
});
for (const btn of panel.querySelectorAll('[data-n]')) btn.addEventListener('click', () => {
    s.budget = +btn.dataset.n;
    changed();
});
sync();
reset();
(document.querySelector('#extensions_settings2') || document.querySelector('#extensions_settings')).append(panel);

ctx.eventSource.on(ctx.eventTypes.CHAT_COMPLETION_SETTINGS_READY, data => {
    if (s.mode === 'off' || !matches(data, s)) return;
    reset();
    const note = prepare(data, s, yaml);
    $p('[data-status]').textContent = data.model + ' · ' + note;
});

const seconds = value => value == null ? '—' : value.toFixed(1) + ' 秒';
function draw(r, now, done) {
    $p('[data-report]').hidden = false;
    $p('[data-phase]').textContent = phase(r, done);
    const amount = r.thoughts ?? (done ? '未返回' : '…');
    $p('[data-stats]').textContent = amount + (r.target ? ' / ' + r.target : '') + ' tokens';
    $p('[data-result]').textContent = compare(r, done);
    $p('[data-track]').hidden = !r.target || r.thoughts == null;
    if (r.target && r.thoughts != null) {
        $p('[data-bar]').style.width = Math.min(100, 100 * r.thoughts / r.target) + '%';
    }
    $p('[data-reason]').textContent = seconds(r.reasoningAt);
    $p('[data-first]').textContent = seconds(r.first);
    $p('[data-time]').textContent = seconds(now);
    const info = [];
    if (r.total != null) info.push('输出总计 ' + r.total + ' tokens');
    if (!done && r.stream && !r.finish && now - (r.last ?? 0) >= 5) {
        info.push('已 ' + Math.floor(now - (r.last ?? 0)) + ' 秒未收到新内容');
    }
    if (done && r.stream && r.first != null) info.push('首字后 ' + seconds(now - r.first));
    $p('[data-extra]').textContent = info.join(' · ');
}

// Observe only matching same-origin requests. Return ST's original promise unchanged.
const previous = window.fetch;
window.fetch = function(input, init) {
    let r;
    try {
        if (s.monitor && s.mode !== 'off' && typeof init?.body === 'string' && init.method === 'POST') {
            const url = new URL(typeof input === 'string' ? input : input.url, location.href);
            if (url.origin === location.origin && url.pathname === '/api/backends/chat-completions/generate') {
                const d = JSON.parse(init.body);
                if (matches(d, s)) {
                    const hint = instruction(s);
                    const sent = hint && d.messages?.some(m => m.role === 'system' && typeof m.content === 'string' && m.content.includes(hint));
                    r = { stream: !!d.stream, requested: s.usage, target: sent ? s.budget : null };
                }
            }
        }
    } catch { /* leave unsupported transports untouched */ }
    const request = previous.apply(this, arguments);
    if (!r) return request;
    const id = ++generation;
    const start = performance.now();
    const elapsed = () => (performance.now() - start) / 1000;
    clearInterval(timer);
    draw(r, 0, false);
    timer = setInterval(() => {
        if (id === generation) draw(r, elapsed(), false);
    }, 250);
    request.then(async response => {
        if (!response.ok) r.failure = 'HTTP ' + response.status;
        else await readUsage(response.clone(), r, elapsed);
    }).catch(error => {
        r.failure = init.signal?.aborted || error?.name === 'AbortError' ? '已停止' : '请求或统计中断';
    }).finally(() => {
        if (id !== generation) return;
        clearInterval(timer);
        draw(r, elapsed(), true);
    });
    return request;
};
