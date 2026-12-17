import { yaml } from '/lib.js';
import { defaults, matches, prepare, instruction, readUsage } from './core.js';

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
  <div class="pt-box">
   <strong>预设可见内容</strong>
   <div data-keep>
    <label class="checkbox_label"><input type="checkbox" data-k="preserve">强调完整保留预设格式与篇幅</label>
    <details><summary>预览追加的提示词</summary><small data-hint></small></details>
   </div>
   <small data-nohint>不添加提示词，预设消息原样发送。</small>
   <small>不修改回复、标签、正则或输出上限。可见内容仍由模型生成，显示方式取决于酒馆设置。</small>
  </div>
  <details><summary>适用模型与用量统计</summary>
   <small>仅用于自定义 OpenAI 兼容接口。自动匹配 Gemini 4 Neon，支持渠道前缀。</small>
   <label>额外匹配一个模型 ID
     <input type="text" class="text_pole" placeholder="可选，完整名称" data-k="alias" autocomplete="off">
   </label>
   <label class="checkbox_label"><input type="checkbox" data-k="monitor">本地读取返回的用量</label>
   <label class="checkbox_label"><input type="checkbox" data-k="usage">流式请求附加 include_usage</label>
   <small>默认只读中转返回的统计。若开启附加参数后报错，请将其关闭。</small>
  </details>
  <div class="pt-log" aria-live="polite">
   <div data-status>等待匹配的请求</div>
   <small data-stats></small>
  </div>
 </div>
</div>`;
const $p = selector => panel.querySelector(selector);
function sync() {
    const soft = Boolean(instruction(s));
    $p('[data-soft]').hidden = !soft;
    $p('[data-keep]').hidden = !soft;
    $p('[data-nohint]').hidden = soft;
    $p('[data-hint]').textContent = instruction(s);
    $p('[data-badge]').textContent = ({off:'已关闭', low:'LOW', soft:'LOW + '+s.budget, prompt:'目标 '+s.budget})[s.mode];
    for (const field of panel.querySelectorAll('[data-k]')) {
        if (field.type === 'checkbox') field.checked = s[field.dataset.k];
        else field.value = s[field.dataset.k];
    }
    $p('[data-k="usage"]').disabled = !s.monitor || s.mode === 'off';
    for (const btn of panel.querySelectorAll('[data-n]')) btn.setAttribute('aria-pressed', String(+btn.dataset.n === s.budget));
}
let generation = 0;
function changed() {
    generation++;
    if (!s.monitor) s.usage = false;
    sync();
    $p('[data-status]').textContent = s.mode === 'off' ? '已关闭，下一次请求不做修改' : '设置已更新，等待匹配的请求';
    $p('[data-stats]').textContent = '';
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
(document.querySelector('#extensions_settings2') || document.querySelector('#extensions_settings')).append(panel);

ctx.eventSource.on(ctx.eventTypes.CHAT_COMPLETION_SETTINGS_READY, data => {
    if (s.mode === 'off' || !matches(data, s)) return;
    generation++;
    const note = prepare(data, s, yaml);
    $p('[data-status]').textContent = data.model + ' · ' + note;
    $p('[data-stats]').textContent = s.monitor ? '等待返回统计…' : '已关闭用量读取';
});

// ST does not include the raw usage object in the streaming generation event.
// Observe a clone only for matched requests to this exact same-origin endpoint.
const previous = window.fetch;
window.fetch = function(input, init) {
    let watch = false;
    try {
        if (s.monitor && s.mode !== 'off' && typeof init?.body === 'string' && init.method === 'POST') {
            const url = new URL(typeof input === 'string' ? input : input.url, location.href);
            if (url.origin === location.origin && url.pathname === '/api/backends/chat-completions/generate') {
                watch = matches(JSON.parse(init.body), s);
            }
        }
    } catch { /* leave unsupported transport untouched */ }
    if (!watch) return previous.apply(this, arguments);
    const id = ++generation;
    const start = performance.now();
    const elapsed = () => ((performance.now() - start) / 1000).toFixed(1);
    const report = msg => { if (generation === id) $p('[data-stats]').textContent = msg; };
    const request = previous.apply(this, arguments);
    request.then(async response => {
        if (!response.ok) return report('HTTP ' + response.status + ' · 请检查中转支持的参数');
        const r = {};
        await readUsage(response.clone(), r, elapsed);
        if (r.error) return report('接口返回错误');
        const parts = [r.thoughts == null ? '思考用量未返回' : '思考 ' + r.thoughts + ' tokens'];
        if (r.total != null) parts.push('输出总计 ' + r.total);
        if (r.first != null) parts.push('首字 ' + r.first + ' 秒');
        if (r.cut) parts.push('达到输出上限');
        report(parts.join(' · '));
    }).catch(() => report('请求中断或统计不可用'));
    return request;
};
