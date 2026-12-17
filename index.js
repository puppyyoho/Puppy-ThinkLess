import { yaml } from '/lib.js';
import { defaults, normalize, matches, modelFamily, prepare, instruction, readUsage, phase, compare, fragmentEstimate, liveStats, routeOf, withPresetMinimum } from './core.js?v=2.0.0-beta.1';
import { scan, mountTimings, observeDisplay, presetCheck, routes } from './insights.js?v=2.0.0-beta.1';
import { mountFloating } from './floating.js?v=2.0.0-beta.1';

import { snapshot, historyPanel } from './history.js?v=2.0.0-beta.1';
import { stallGuard, trackOutput } from './resume.js?v=2.0.0-beta.1';

const ctx = SillyTavern.getContext();
const key = 'puppyThinkLessBeta2';
const s = ctx.extensionSettings[key] = normalize(ctx.extensionSettings[key] ??
    {...ctx.extensionSettings.puppyThinkLess, resume:false, preserve:true});
const puppy = new URL('./puppy.png', import.meta.url).href;
const icon = (paths, size = 18) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${paths}</svg>`;
const modes = [
    ['low','仅调低','请求 LOW，保持预设原样。'],
    ['soft','调低＋目标','请求 LOW，额外提示思考用量目标。'],
    ['direct','直接创作','请求 LOW，从预设指定的首个栏目开始。'],
    ['prompt','仅目标','只追加提示，适合不支持 LOW 的中转。'],
    ['off','关闭','沿用酒馆设置，停止插件统计。'],
];
const transports = [
    ['standard','标准 LOW','使用 reasoning_effort，适合常见兼容中转。'],
    ['google','Google 专属','使用 extra_body，需中转支持 Google 参数。'],
];
const chevron = icon('<path d="m9 6 6 6-6 6"/>',16);
const host = document.createElement('div');
host.id = 'puppy-thinkless';
const panel = host.attachShadow({ mode: 'open' });
const $p = selector => panel.querySelector(selector);
panel.innerHTML = `
<link rel="stylesheet" href="${new URL('./style.css?v=2.0.0-beta.1', import.meta.url).href}">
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
  <div class="subtitle"><span class="eq"><i></i><i></i><i></i><i></i><i></i></span>2.0 BETA · Neon / Carbon</div>
  <img class="mascot" alt="" src="${puppy}" draggable="false">
  <div class="actions">
   <button class="icon" data-pin aria-label="固定面板" title="固定面板" aria-pressed="false">${icon('<path d="m15 3 6 6-2.5 1.5-4 4-.5 4-8.5-8.5 4-.5 4-4Z M9.5 14.5 3 21"/>',17)}</button>
   <button class="icon" data-close aria-label="关闭面板" title="关闭面板">${icon('<path d="m6 6 12 12M6 18 18 6"/>')}</button>
  </div>
 </header>
 <main>
  <div class="setting-rows">
   <button type="button" data-page="mode">原生思考<span></span>${chevron}</button>
   <button type="button" data-page="transport">参数模式<span></span>${chevron}</button>
  </div>
  <small data-route-note></small>
  <div data-soft>
   <div data-budget>
   <div class="line"><label for="pt-count">软目标 <span>Tokens</span></label>
    <div class="edit"><input id="pt-count" aria-label="自定义软目标" type="number" min="0" max="8192" step="1" inputmode="numeric" data-k="budget">${icon('<path d="m5 15 12-12 4 4-12 12-6 2Z M14 6l4 4"/>',13)}</div>
   </div>
   <div class="nums">${[0,128,256].map(n => `<button data-n="${n}">${n}</button>`).join('')}</div>
   <small data-zero>0 仅表示尽量跳过原生思考，不限制预设篇幅。</small>
   </div>
   <label class="switch">保护预设可见段落<input type="checkbox" role="switch" data-k="preserve"></label>
   <div class="line length" data-length>
    <label for="pt-words">预设篇幅目标 <span>字</span></label>
    <input id="pt-words" type="number" inputmode="numeric" min="0" max="20000" step="1" data-k="words">
   </div>
   <div data-tag>
    <div class="line length"><label for="pt-tag">核对标签</label>
     <label class="tag-edit"><input id="pt-tag" data-k="tagName" maxlength="50" autocomplete="off" spellcheck="false" aria-describedby="pt-tag-help">
      ${icon('<path d="m5 15 12-12 4 4-12 12-6 2Z M14 6l4 4"/>',13)}</label>
    </div>
    <small id="pt-tag-help" hidden>填写标签名，如 story-record。保留上次有效设置。</small>
    <small data-protect-note></small>
   </div>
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
  <button type="button" class="line diagnostics" aria-controls="pt-check" aria-expanded="false" data-check>预设检查与耗时<span data-review>查看 ›</span></button>
  <section id="pt-check" hidden>
   <h3>预设冲突提示</h3>
   <div data-scan></div>
   <small>仅检查当前请求的系统和开发者指令。命中措辞不代表一定冲突，原文保留。</small>
   <h3>本次耗时</h3><div data-timing></div>
   <small>从发出请求开始计时。首个数据块可能是心跳，酒馆显示以关联的正文区域首次更新估计。无法测量时显示 —。</small>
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
   <small>OpenAI 兼容 / Vertex AI · v2.0.0-beta.1</small>
  </details>
 </main>
 <section data-picker hidden aria-labelledby="pt-page-name">
  <div class="picker-head"><button type="button" data-return>‹ 返回</button><h3 id="pt-page-name"></h3></div>
  <div data-choices></div>
 </section>
 <section data-archive hidden>
  <div class="line"><button data-back>‹ 返回</button><h3>生成记录</h3><button data-clear>清空记录</button></div>
  <div class="nums archive-tabs"><button data-recent aria-pressed="true">最近记录</button><button data-compare aria-pressed="false">方案对比</button></div>
  <small data-memory></small><div data-list></div>
 </section>
</section>`;
const ui = mountFloating(host, panel);
const timings = mountTimings(panel);
$p('[data-check]').onclick = () => {
    const box = $p('#pt-check');
    box.hidden = !box.hidden;
    $p('[data-check]').setAttribute('aria-expanded',String(!box.hidden));
    if (!box.hidden) box.scrollIntoView({block:'nearest'});
};
const guard = stallGuard(() => SillyTavern.getContext(), () => s.resume && s.monitor && s.mode !== 'off');
let displayed;
const saveRow = historyPanel(panel, deleted => {
    if (displayed && (deleted == null || deleted === displayed)) reset();
});
function sync() {
    const vertex = SillyTavern.getContext().chatCompletionSettings?.chat_completion_source === 'vertexai';
    const budget = ['soft','prompt'].includes(s.mode);
    $p('[data-page=mode] span').textContent = modes.find(([k])=>k===s.mode)[1];
    const route = $p('[data-page=transport]');
    route.hidden = ['off','prompt'].includes(s.mode);
    route.disabled = vertex;
    route.querySelector('span').textContent = vertex ? 'Vertex 原生' : routes[s.transport];
    $p('[data-route-note]').textContent = [
        s.mode === 'direct' ? '直接按预设开篇，保留可见栏目。' : '',
        s.mode === 'prompt' ? '仅追加篇幅和软目标提示，不注入调低参数。'
        : s.mode === 'off' ? '' : vertex ? '使用 Vertex 原生通道，旧版后端需要配套补丁。'
        : s.transport === 'google' ? '需中转支持 extra_body。关闭推理摘要，仍会有原生思考。' : '',
    ].filter(Boolean).join(' ');
    $p('[data-soft]').hidden = s.mode === 'off';
    $p('[data-budget]').hidden = !budget;
    $p('[data-length]').hidden = !s.preserve;
    $p('[data-tag]').hidden = !s.preserve;
    $p('[data-protect-note]').textContent = s.mode === 'low' ? '仅核对可见标签和字数，不追加指令。' : '若预设要求更长，优先遵循预设。';
    $p('[data-zero]').hidden = s.budget !== 0;
    $p('[data-option]').hidden = !s.monitor || s.mode === 'off' || SillyTavern.getContext().chatCompletionSettings?.chat_completion_source === 'vertexai';
    $p('.resume').hidden = !s.monitor || s.mode === 'off';
    $p('[data-resume-note]').hidden = !s.resume || !s.monitor || s.mode === 'off';
    for (const field of panel.querySelectorAll('[data-k]')) {
        if (field.type === 'checkbox') field.checked = s[field.dataset.k];
        else field.value = s[field.dataset.k];
    }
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
    timings(null);
    $p('[data-scan]').textContent = '等待下一次匹配的请求';
    $p('[data-review]').textContent = '查看 ›';
    $p('[data-phase]').textContent = s.mode === 'off' ? '已关闭' : s.monitor ? '等待请求' : '统计已关闭';
    for (const k of ['stats','reason','first','time']) $p('[data-'+k+']').textContent = '—';
    for (const k of ['result','extra','status','preset','estimate']) $p('[data-'+k+']').textContent = '';
    const budget = ['soft','prompt'].includes(s.mode);
    $p('[data-target]').textContent = budget ? ' / ' + s.budget : '';
    $p('[data-bar]').style.width = '0%';
    $p('.track').hidden = !budget || s.budget === 0;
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
    if (k === 'tagName') {
        const tag = field.value.trim().replace(/^<([^<>]+)>$/, '$1');
        const valid = !!tag && normalize({tagName:tag}).tagName === tag;
        $p('#pt-tag-help').hidden = valid;
        if (!valid) { field.value = s.tagName; return; }
        s.tagName = tag;
    } else s[k] = field.type === 'checkbox' ? field.checked : field.value.trim();
    if (['budget','words','tagName'].includes(k)) Object.assign(s, normalize(s));
    changed();
});
const picker = $p('[data-picker]');
const card = $p('#puppy-panel');
let opener, previousScroll;
function returnToMain() {
    picker.hidden = true;
    $p('main').hidden = false;
    card.scrollTop = previousScroll;
    opener?.focus({preventScroll:true});
}
$p('[data-return]').onclick = returnToMain;
for (const row of panel.querySelectorAll('[data-page]')) row.onclick = () => {
    opener = row;
    previousScroll = card.scrollTop;
    const field = row.dataset.page;
    const entries = field === 'mode' ? modes : transports;
    $p('#pt-page-name').textContent = field === 'mode' ? '原生思考' : '参数模式';
    const list = $p('[data-choices]');
    list.replaceChildren();
    for (const [value,name,description] of entries) {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.choice = value;
        button.setAttribute('aria-pressed', String(s[field] === value));
        button.innerHTML = `<div><b>${name}</b><small>${description}</small></div>${icon('<path d="m5 12 4 4L19 6"/>',20)}`;
        button.onclick = () => {
            if (s[field] !== value) { s[field] = value; changed(); }
            returnToMain();
        };
        list.append(button);
    }
    $p('main').hidden = true;
    picker.hidden = false;
    card.scrollTop = 0;
    $p('[data-return]').focus({preventScroll:true});
};
for (const btn of panel.querySelectorAll('[data-n]')) btn.addEventListener('click', () => {
    if (+btn.dataset.n !== s.budget) { s.budget = +btn.dataset.n; changed(); }
});
sync();
reset();
if (ctx.eventTypes.CHATCOMPLETION_SOURCE_CHANGED) ctx.eventSource.on(ctx.eventTypes.CHATCOMPLETION_SOURCE_CHANGED, sync);

ctx.eventSource.on(ctx.eventTypes.CHAT_COMPLETION_SETTINGS_READY, data => {
    if (s.mode === 'off' || !matches(data, s)) return;
    reset();
    const review = scan(data.messages);
    $p('[data-scan]').textContent = review;
    $p('[data-review]').textContent = review.includes('×') ? '有提示 ›' : '查看 ›';
    const note = prepare(data, s, yaml);
    $p('[data-status]').textContent = data.model + ' · ' + note;
});

const seconds = value => value == null ? '—' : value.toFixed(1) + ' 秒';
function draw(r, now, done) {
    timings(r);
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
    $p('[data-preset]').textContent = presetCheck(r,done);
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
                    const effective = withPresetMinimum(s,d.messages);
                    const hint = instruction(effective);
                    const sent = hint && d.messages?.some(m => m.role === 'system' && typeof m.content === 'string' && m.content.includes(hint));
                    const at = Date.now();
                    r = { id: at + '-' + Math.random().toString(36).slice(2), at, stream: !!d.stream,
                        mode: s.mode, family: modelFamily(d.model), vertex: d.chat_completion_source === 'vertexai', requested: s.usage,
                        outputUnits: 0, route: routeOf(d,s,yaml), tagName:s.tagName, protect: s.preserve,
                        words: s.preserve ? effective.words : 0, target: sent && s.mode !== 'direct' ? s.budget : null };
                    if (hint && !sent) r.route = 'skip';
                    if (r.route === 'skip') $p('[data-status]').textContent += ' · ' + routes.skip;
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
    let finishDisplay;
    try { finishDisplay = observeDisplay(SillyTavern.getContext(), init.signal, r, elapsed); } catch { /* timing is optional */ }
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
        r.headersAt = elapsed();
        if (!response.ok) r.failure = 'HTTP ' + response.status;
        else await readUsage(response.clone(), r, elapsed);
    }).catch(error => {
        r.failure = init.signal?.aborted || error?.name === 'AbortError' ? '已停止' : '请求或统计中断';
    }).finally(async () => {
        const duration = elapsed();
        if (id === generation) clearInterval(timer);
        const displayDone = finishDisplay?.();
        if (r.handover) await r.handover;
        if (id === generation) {
            displayed = r.id;
            draw(r, duration, true);
        }
        await displayDone;
        if (id === generation) timings(r);
        saveRow(snapshot(r, duration));
    });
    return request;
};
