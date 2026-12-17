import { yaml } from '/lib.js';
import { defaults, normalize, matches, modelFamily, prepare, instruction, readUsage, phase, compare, fragmentEstimate, liveStats } from './core.js?v=1.6.0';
import { mountFloating } from './floating.js?v=1.6.0';

import { snapshot, historyPanel } from './history.js?v=1.6.0';
import { stallGuard, trackOutput } from './resume.js?v=1.6.0';

const ctx = SillyTavern.getContext();
const key = 'puppyThinkLess';
const s = ctx.extensionSettings[key] = normalize(ctx.extensionSettings[key]);
const puppy = new URL('./puppy.png', import.meta.url).href;
const icon = (paths, size = 18) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${paths}</svg>`;
const modes = [
    ['off','关闭','沿用酒馆原设置'],
    ['low','仅调低','请求 low，保持预设原样'],
    ['soft','调低＋目标','请求 low，附加软目标'],
    ['prompt','仅目标','仅附加软目标，兼容不支持 low 的中转'],
];
const host = document.createElement('div');
host.id = 'puppy-thinkless';
const panel = host.attachShadow({ mode: 'open' });
const $p = selector => panel.querySelector(selector);
panel.innerHTML = `
<link rel="stylesheet" href="${new URL('./style.css?v=1.6.0', import.meta.url).href}">
<div class="live-pill" hidden aria-hidden="true">
 <div data-metrics>
  <b data-live-label></b><span data-live-time></span>
  <span data-live-key></span><span data-live-detail></span>
 </div>
 <div data-quote><b></b><span></span></div>
</div>
<button class="ball puppy-art" type="button" aria-label="Puppy ThinkLess，点开面板，拖动可移动" title="Puppy ThinkLess · 点开 / 拖动" aria-controls="puppy-panel" aria-expanded="false">
 <img alt="" src="${puppy}" draggable="false"><i></i>
</button>
<section id="puppy-panel" role="dialog" aria-label="Puppy ThinkLess" hidden>
 <header>
  <div class="brand">Puppy <em>ThinkLess</em></div>
  <div class="subtitle"><span class="eq"><i></i><i></i><i></i><i></i><i></i></span>Neon · Carbon</div>
  <img class="mascot" alt="" src="${puppy}" draggable="false">
  <div class="actions">
   <button class="icon" data-pin aria-label="固定面板" title="固定面板" aria-pressed="false">${icon('<path d="m15 3 6 6-2.5 1.5-4 4-.5 4-8.5-8.5 4-.5 4-4Z M9.5 14.5 3 21"/>',17)}</button>
   <button class="icon" data-close aria-label="关闭面板" title="关闭面板">${icon('<path d="m6 6 12 12M6 18 18 6"/>')}</button>
  </div>
 </header>
 <main>
  <div class="line"><h3>原生思考</h3><span data-badge></span></div>
  <div class="modes" role="group" aria-label="工作模式">
   ${modes.map(([k,label,tip])=>`<button data-mode="${k}" title="${tip}">${label}</button>`).join('')}
  </div>
  <div data-soft>
   <div class="line"><label for="pt-count">软目标 <span>Tokens</span></label>
    <div class="edit"><input id="pt-count" aria-label="自定义软目标" type="number" min="0" max="8192" step="1" inputmode="numeric" data-k="budget">${icon('<path d="m5 15 12-12 4 4-12 12-6 2Z M14 6l4 4"/>',13)}</div>
   </div>
   <div class="nums">${[0,128,256].map(n => `<button data-n="${n}">${n}</button>`).join('')}</div>
   <label class="switch">加强预设可见段落<input type="checkbox" role="switch" data-k="preserve"></label>
   <div class="line length" data-length>
    <label for="pt-words">预设篇幅目标 <span>字</span></label>
    <input id="pt-words" type="number" inputmode="numeric" min="0" max="20000" step="1" data-k="words">
   </div>
   <small data-zero>0 仅表示尽量跳过原生思考，不限制预设篇幅。</small>
  </div>
  <section class="log" aria-label="原生思考统计">
   <div class="line"><h3>思考用量</h3><button data-history></button><span class="phase" role="status" data-phase></span></div>
   <div class="line count"><div><b data-stats>—</b><span data-target></span> <span>tokens</span></div><span data-result></span></div>
   <div class="track"><div data-bar></div></div>
   <small data-estimate></small>
   <div class="times">
    <div><b data-reason>—</b>首个推理片段</div>
    <div><b data-first>—</b>正文首字</div>
    <div><b data-time>—</b>总耗时</div>
   </div>
   <small data-preset></small>
   <small data-extra></small>
   <small data-status></small>
  </section>
  <label class="switch resume">正文停顿 10 秒自动续写<input type="checkbox" role="switch" data-k="resume"></label>
  <small data-resume-note>单聊流式回复最多尝试一次，会额外发起请求。</small>
  <details>
   <summary>${icon('<path d="M3 6h4m4 0h10M3 18h10m4 0h4"/><circle cx="9" cy="6" r="2.2"/><circle cx="15" cy="18" r="2.2"/>',16)}更多设置${icon('<path d="m6 9 6 6 6-6"/>',16)}</summary>
   <div class="size-control">
    <div>
     <div class="line"><label for="pt-size">悬浮球大小</label><output for="pt-size"></output></div>
     <input id="pt-size" type="range" min="28" max="80" value="44">
     <button type="button" data-size-reset>恢复默认</button>
    </div>
    <div class="puppy-art" aria-hidden="true"><img alt="" src="${puppy}" draggable="false"><i></i></div>
   </div>
   <label class="switch">悬浮球实时胶囊<input type="checkbox" role="switch" data-live-toggle></label>
   <small>开启用量统计后，生成时展开，结束 5 秒后收起。≈ 表示估算。</small>
   <div data-sayings-group>
    <label class="switch">小狗碎碎念<input type="checkbox" role="switch" data-sayings></label>
    <div data-frequency>
     <div class="nums" role="group" aria-label="碎碎念频率">
      <button type="button" data-rate="rare">偶尔</button>
      <button type="button" data-rate="normal">适中</button>
      <button type="button" data-rate="often">话痨</button>
     </div>
     <div class="line"><small data-interval></small><button type="button" data-custom-open aria-expanded="false" aria-controls="pt-editor">自己写</button></div>
     <div id="pt-editor" data-custom-editor hidden>
      <label for="pt-sayings">每行一条，用 / 分成上下两句，每句最多 8 字。</label>
      <textarea id="pt-sayings" rows="3" placeholder="今天的抱抱/还剩好多库存" maxlength="5000" spellcheck="false"></textarea>
      <small role="status" data-custom-feedback>自动保存在本机，与内置语录随机混播。</small>
     </div>
    </div>
   </div>
   <label class="switch">读取用量统计<input type="checkbox" role="switch" data-k="monitor"></label>
   <label class="switch" data-option>流式请求附加用量统计<input type="checkbox" role="switch" data-k="usage"></label>
   <small>缺少统计时可开启流式用量。若中转报错，请关闭此项。软目标可能超出，不会截断正文。</small>
   <label class="alias">额外匹配的模型 ID
    <input type="text" placeholder="可选，填写完整模型名" data-k="alias" autocomplete="off">
   </label>
   <small>OpenAI 兼容 / Vertex AI · v1.6.0</small>
  </details>
 </main>
 <section data-archive hidden>
  <div class="line"><button data-back>‹ 返回</button><h3>生成记录</h3><button data-clear>清空记录</button></div>
  <small data-memory></small><div data-list></div>
 </section>
</section>`;
const ui = mountFloating(host, panel);
const guard = stallGuard(() => SillyTavern.getContext(), () => s.resume && s.monitor && s.mode !== 'off');
let displayed;
const saveRow = historyPanel(panel, deleted => {
    if (displayed && (deleted == null || deleted === displayed)) reset();
});
function sync() {
    const soft = Boolean(instruction(s));
    $p('[data-soft]').hidden = !soft;
    $p('[data-length]').hidden = !s.preserve;
    $p('[data-zero]').hidden = s.budget !== 0;
    $p('[data-option]').hidden = !s.monitor || s.mode === 'off' || SillyTavern.getContext().chatCompletionSettings?.chat_completion_source === 'vertexai';
    $p('.resume').hidden = !s.monitor || s.mode === 'off';
    $p('[data-resume-note]').hidden = !s.resume || !s.monitor || s.mode === 'off';
    $p('[data-badge]').textContent = ({off:'沿用酒馆设置', low:'LOW · 不改预设', soft:'LOW + 软目标', prompt:'兼容模式'})[s.mode];
    for (const field of panel.querySelectorAll('[data-k]')) {
        if (field.type === 'checkbox') field.checked = s[field.dataset.k];
        else field.value = s[field.dataset.k];
    }
    for (const btn of panel.querySelectorAll('[data-mode]')) btn.setAttribute('aria-pressed', String(btn.dataset.mode === s.mode));
    for (const btn of panel.querySelectorAll('[data-n]')) btn.setAttribute('aria-pressed', String(+btn.dataset.n === s.budget));
}
let generation = 0;
let timer;
function reset() {
    displayed = null;
    generation++;
    clearInterval(timer);
    const off = s.mode === 'off' || !s.monitor;
    ui.state(off ? 'off' : 'idle');
    ui.live(null);
    $p('[data-phase]').textContent = s.mode === 'off' ? '已关闭' : s.monitor ? '等待请求' : '统计已关闭';
    for (const k of ['stats','reason','first','time']) $p('[data-'+k+']').textContent = '—';
    for (const k of ['result','extra','status','preset','estimate']) $p('[data-'+k+']').textContent = '';
    $p('[data-target]').textContent = instruction(s) ? ' / ' + s.budget : '';
    $p('[data-bar]').style.width = '0%';
    $p('.track').hidden = !instruction(s) || s.budget === 0;
}
function changed() {
    guard.cancel();
    if (!s.monitor) { s.usage = false; s.resume = false; }
    sync();
    reset();
    ctx.saveSettingsDebounced();
}
panel.addEventListener('change', e => {
    const field = e.target;
    const k = field.dataset.k;
    if (!Object.hasOwn(defaults, k)) return;
    s[k] = field.type === 'checkbox' ? field.checked : field.value.trim();
    if (k === 'budget' || k === 'words') Object.assign(s, normalize(s));
    changed();
});
for (const btn of panel.querySelectorAll('[data-mode]')) btn.addEventListener('click', () => {
    if (btn.dataset.mode !== s.mode) { s.mode = btn.dataset.mode; changed(); }
});
for (const btn of panel.querySelectorAll('[data-n]')) btn.addEventListener('click', () => {
    if (+btn.dataset.n !== s.budget) { s.budget = +btn.dataset.n; changed(); }
});
sync();
reset();

ctx.eventSource.on(ctx.eventTypes.CHAT_COMPLETION_SETTINGS_READY, data => {
    if (s.mode === 'off' || !matches(data, s)) return;
    reset();
    const note = prepare(data, s, yaml);
    $p('[data-status]').textContent = data.model + ' · ' + note;
});

const seconds = value => value == null ? '—' : value.toFixed(1) + ' 秒';
function draw(r, now, done) {
    const warn = r.failure || r.error || r.unconfirmed || ['length','content_filter'].includes(r.finish);
    ui.state(warn ? 'warn' : !done ? 'busy' : r.target != null && r.thoughts > r.target ? 'over' : 'done');
    const live = liveStats(r, now, done);
    ui.live(live, done);
    $p('[data-phase]').textContent = phase(r, done);
    const estimate = fragmentEstimate(r);
    $p('[data-stats]').textContent = estimate != null ? '≈ ' + estimate : r.thoughts ?? (done ? '—' : '…');
    $p('[data-target]').textContent = estimate == null && r.target != null ? ' / ' + r.target : '';
    $p('[data-estimate]').textContent = estimate == null ? '' : done
        ? '接口未提供思考分项。片段可能只是摘要，无法判断实际用量是否达标。'
        : '等待接口回传思考分项，当前仅按片段长度估算。';
    $p('[data-result]').textContent = compare(r, done).replace('下方流式用量','流式用量');
    $p('.track').hidden = estimate != null || !(r.target > 0);
    if (r.target > 0 && r.thoughts != null) {
        $p('[data-bar]').style.width = Math.min(100, 100 * r.thoughts / r.target) + '%';
    }
    $p('[data-reason]').textContent = seconds(r.reasoningAt);
    $p('[data-first]').textContent = seconds(r.first);
    $p('[data-time]').textContent = seconds(now);
    const info = [];
    if (r.candidates != null) info.push('候选输出 ' + r.candidates + ' tokens');
    if (r.words && r.chars != null) {
        const result = r.closed ? (r.chars >= r.words ? '已达标' : '还差 ' + (r.words - r.chars) + ' 字') : done ? '标签未闭合' : '写入中';
        $p('[data-preset]').textContent = '预设记录 ' + r.chars + ' / ' + r.words + ' 字 · ' + result;
    } else if (done && r.words) $p('[data-preset]').textContent = '未识别到预设记录标签';
    if (r.total != null) info.push('输出总计 ' + r.total + ' tokens');
    if (live.label === '已停顿') {
        info.push('已 ' + Math.floor(now - r.last) + ' 秒无新进度');
    }
    if (done && r.stream && r.first != null) info.push('首字后 ' + seconds(now - r.first));
    $p('[data-extra]').textContent = info.join(' · ');
}

// Observe only matching same-origin requests. Return ST's original promise unchanged.
const previous = window.fetch;
window.fetch = function(input, init) {
    let r, check, progress;
    try {
        if (s.monitor && s.mode !== 'off' && typeof init?.body === 'string' && init.method === 'POST') {
            const url = new URL(typeof input === 'string' ? input : input.url, location.href);
            if (url.origin === location.origin && url.pathname === '/api/backends/chat-completions/generate') {
                const d = JSON.parse(init.body);
                if (matches(d, s)) {
                    const hint = instruction(s);
                    const sent = hint && d.messages?.some(m => m.role === 'system' && typeof m.content === 'string' && m.content.includes(hint));
                    const at = Date.now();
                    r = { id: at + '-' + Math.random().toString(36).slice(2), at, stream: !!d.stream,
                        mode: s.mode, family: modelFamily(d.model), vertex: d.chat_completion_source === 'vertexai', requested: s.usage,
                        outputUnits: 0,
                        words: sent && s.preserve ? s.words : 0, target: sent ? s.budget : null };
                    check = guard.arm(r, d, init.signal);
                    if (r.stream) progress = trackOutput(() => SillyTavern.getContext(), init.signal);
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
        if (id === generation) {
            const now = elapsed();
            progress?.(r, now);
            check?.(now);
            draw(r, now, false);
        }
    }, 250);
    request.then(async response => {
        if (!response.ok) r.failure = 'HTTP ' + response.status;
        else await readUsage(response.clone(), r, elapsed);
    }).catch(error => {
        r.failure = init.signal?.aborted || error?.name === 'AbortError' ? '已停止' : '请求或统计中断';
    }).finally(async () => {
        const duration = elapsed();
        if (id === generation) clearInterval(timer);
        if (r.handover) await r.handover;
        if (id === generation) {
            displayed = r.id;
            draw(r, duration, true);
        }
        saveRow(snapshot(r, duration));
    });
    return request;
};
