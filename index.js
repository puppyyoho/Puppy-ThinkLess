import { yaml } from '/lib.js';
import { mountUpdates, version } from './updates.js?v=2.9.3';
import { isOpenRouter, defaults, normalize, requestSettings, modelFamily, prepare, inspectHints, readUsage, phase, compare, fragmentEstimate, liveStats, routeOf, withPresetMinimum, compositionEnabled, tagCandidates, countPreset, countOutput } from './core.js?v=2.9.2-tt.1';
import { effortFor, effectiveSettings, forwardingResult } from './core.js?v=2.9.2-tt.1';
import { startRoute, routeSummary } from './model-route.js?v=2.9.0';
import { backendMode } from './native.js?v=2.9.2-tt.1';
import { channelName, mountTimings, observeDisplay, presetCheck, fullReport, routes, routeText, protectionNames } from './insights.js?v=2.9.2';
import { displayName, mountFloating } from './floating.js?v=2.8.6';

import { snapshot, historyPanel } from './history.js?v=2.9.2';
import { trackReplies } from './reply-scope.js?v=2.9.3';
import { tauriObserveOnly } from './tauri.js?v=2.9.3';
import { renderBattle } from './battle.js?v=2.9.2';
import { stallGuard, trackOutput } from './resume.js?v=2.8.2';

import { createMemory, profileFor, connectionFor, savedTags } from './profiles.js?v=2.8.2';
import { copyDiagnosis } from './reports.js?v=2.9.3';

import { trackActivity } from './activity.js?v=2.8.2';
import { mountJournal } from './journal-view.js?v=2.8.2';
import { mountVertexInstaller } from './vertex-installer.js?v=2.8.6';
import { mountTermux } from './termux.js?v=2.8.6';

const context = () => SillyTavern.getContext();
const tauri = !!window.__TAURITAVERN__;
const backend = () => backendMode(context().chatCompletionSettings, document, tauri);
const ctx = context();
const key = 'puppyThinkLess';
const stable = ctx.extensionSettings[key];
// Carry the beta journal ID across once. Subsequent edits belong to the release.
const upgrade = !stable?.reportId && ctx.extensionSettings.puppyThinkLessBeta24;
const saved = upgrade || stable || {
    ...(ctx.extensionSettings.puppyThinkLessBeta22 ?? ctx.extensionSettings.puppyThinkLessBeta21 ?? ctx.extensionSettings.puppyThinkLessBeta2), resume:false,
};
const base = ctx.extensionSettings[key] = normalize(saved);
// Before 2.1, LOW alone never appended a prompt, even with counting enabled.
if (saved.mode === 'low' && saved.protection == null) base.protection = 'check';
const tagLibrary = savedTags(base);
const memory = createMemory(base);
const s = memory.view;
memory.select(profileFor(ctx));
const puppy = new URL('./puppy.png', import.meta.url).href;
const icon = (paths, size = 18) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${paths}</svg>`;
const modes = [
    ['params','纯参数压制','只调节思考档位。保留字数和标签统计，不追加提示词。'],
    ['low','轻度压制','请求模型的低档位，不设思考软目标。'],
    ['soft','加强压制','调低思考参数，再用提示词指定软目标。'],
    ['direct','直接创作','调低思考参数，提示从预设首个可见栏目开篇。'],
    ['prompt','提示词压制','只追加提示词，适合不支持调低参数的中转。'],
    ['preset','仅护预设','沿用酒馆原有思考设置，只使用下方的篇幅保护。'],
    ['off','关闭','沿用酒馆设置，停止插件统计。'],
];
const protections = [
    ['check','仅统计','只核对字数与标签，不追加篇幅要求。'],
    ['normal','标准','提醒保留可见栏目与篇幅，识别预设的字数要求。'],
    ['strong','加强','强调分段写全、补足细节并闭合标签。'],
    ['full','完整','优先满足长度目标，逐段写全，正文篇幅单独计算。'],
];
const transports = [
    ['standard','通用模式','通过 reasoning_effort 设置档位，适合常见的 OpenAI 兼容中转。'],
    ['google','谷歌模式','通过 extra_body 传入谷歌参数，需中转支持。'],
];
const chevron = icon('<path d="m9 6 6 6-6 6"/>',16);
const host = document.createElement('div');
host.id = 'puppy-thinkless';
const heliumLevels = [
    ['minimal','MINIMAL','Helium 最低档，优先减少原生思考。仍可能产生思考用量。'],
    ['low','LOW','保留更多思考空间。中转不支持 MINIMAL 时也可使用。'],
];
const panel = host.attachShadow({ mode: 'open' });
const $p = selector => panel.querySelector(selector);
panel.innerHTML = `
<link rel="stylesheet" href="${new URL('./style.css?v=2.9.0', import.meta.url).href}">
<div class="live-pill" hidden aria-hidden="true">
 <div data-metrics>
  <b data-live-label></b><span data-live-time></span>
  <span data-live-key></span><span data-live-detail></span>
 </div>
 <div data-quote><b></b><span></span></div>
</div>
<button class="ball puppy-art" type="button" aria-label="${displayName}，点开面板，拖动可移动" title="${displayName} · 点开 / 拖动" aria-controls="puppy-panel" aria-expanded="false">
 <img alt="" src="${puppy}" draggable="false"><i></i>
</button>
<section id="puppy-panel" role="dialog" aria-label="${displayName}" hidden>
 <header>
  <div class="brand">Puppy <em>ThinkLess</em></div>
  <div class="subtitle" title="Neon / Carbon / Hydrogen / Helium">
   <span class="bbq">
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#713834" stroke-width="1.5" stroke-linecap="round" aria-hidden="true">
     <g transform="rotate(42 12 12)">
      <path d="M12 -1v26" stroke-width="2"/>
      <rect x="7" y="1" width="10" height="6.5" rx="2.5" fill="#fa967e"/>
      <rect x="7.5" y="7.5" width="9" height="4" rx="1.8" fill="#94c8a2"/>
      <rect x="6.5" y="11.5" width="11" height="7" rx="2.5" fill="#ffbf61"/>
      <path d="M10 1v2m3-2v2m-3 8.5V14m3-2.5V14"/>
     </g>
     <path d="M3 5h5M5.5 2.5v5M18 19h3m-1.5-1.5v3" stroke="#cc6383"/>
    </svg>嘎嘎烧烤
   </span>
   <span class="eq" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>${version}
  </div>
  <button class="mascot" type="button" aria-label="摸摸小狗"><img alt="" src="${puppy}" draggable="false"></button><span class="pt-pat" role="status" hidden></span>
  <div class="actions">
   <button class="icon" data-pin aria-label="固定面板" title="固定面板" aria-pressed="false">${icon('<path d="m15 3 6 6-2.5 1.5-4 4-.5 4-8.5-8.5 4-.5 4-4Z M9.5 14.5 3 21"/>',17)}</button>
   <button class="icon" data-close aria-label="关闭面板" title="关闭面板">${icon('<path d="m6 6 12 12M6 18 18 6"/>')}</button>
  </div>
 </header>
 <main>
  <div class="setting-rows">
   <button type="button" data-page="mode">思考控制<span></span>${chevron}</button>
   <button type="button" data-page="helium" hidden>Helium 档位<span></span>${chevron}</button>
   <button type="button" data-page="transport">参数注入方式<span></span>${chevron}</button>
  </div>
  <small data-route-note></small>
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
   <div data-length-report hidden>
    <div class="line"><b>思维链长度</b><span data-amount></span></div>
    <div class="line" data-progress><div class="track"><div data-fill></div></div><b data-percent></b></div>
    <div data-detail></div>
   </div>
   <small data-extra></small>
   <small data-model-route hidden role="status"></small>
   <small data-status></small>
  </section>
  <div class="diagnose">
   <button type="button" class="line" aria-controls="pt-times" aria-expanded="false" data-times-toggle>本次耗时<span>展开</span></button>
   <button type="button" data-copy aria-live="polite">复制诊断</button>
  </div>
  <section id="pt-times" hidden>
   <small data-sent></small><div data-timing></div>
   <section class="pt-battle" data-battle hidden aria-live="polite"></section>
   <small>从发出请求开始计时。首个数据块可能是心跳，酒馆显示以关联的正文区域首次更新估计。无法测量时显示 —。</small>
  </section>
  <div data-soft>
   <div data-budget>
   <div class="line"><label for="pt-count">软目标 <span>Tokens</span></label>
    <div class="edit"><input id="pt-count" aria-label="自定义软目标" type="number" min="0" max="8192" step="1" inputmode="numeric" data-k="budget">${icon('<path d="m5 15 12-12 4 4-12 12-6 2Z M14 6l4 4"/>',13)}</div>
   </div>
   <div class="nums">${[0,128,256].map(n => `<button data-n="${n}">${n}</button>`).join('')}</div>
   <small data-zero>0 仅表示尽量跳过原生思考，不限制预设篇幅。</small>
   </div>
   <label class="switch" data-preserve>保护预设可见段落<input type="checkbox" role="switch" data-k="preserve"></label>
   <div class="line length" data-length>
    <label for="pt-words">思维链长度目标 <span>字</span></label>
    <input id="pt-words" type="number" inputmode="numeric" min="0" max="20000" step="1" data-k="words">
   </div>
   <div data-tag>
    <button type="button" data-page="protection">保护强度<span></span>${chevron}</button>
    <button type="button" data-page="tagMode">标签识别<span></span>${chevron}</button>
    <small data-protect-note></small>
    <label class="switch pt-composition">使用内置思维链锁<input type="checkbox" role="switch" data-k="composition" aria-describedby="pt-footer-note"></label>
    <small id="pt-footer-note"></small>
   </div>
  </div>
  <label class="switch resume">正文停顿 10 秒自动续写<input type="checkbox" role="switch" data-k="resume"></label>
  <small data-resume-note>单聊流式回复最多尝试一次，会额外发起请求。</small>
  <button type="button" data-journal-open class="jr-entry">统计报告<span>陪伴纪念册与成就馆</span>${chevron}</button>
  <label class="switch memory-switch">独立配置记忆<input type="checkbox" role="switch" data-independent></label>
  <div data-profile hidden>
   <b data-profile-name></b>
   <small data-profile-note></small>
   <button type="button" data-forget hidden>恢复通用配置</button>
  </div>
  <button type="button" data-page="appearance">
   ${icon('<path d="M12 3a9 9 0 1 0 0 18c2 0 2.5-1.7 1.5-3-1.4-2 0-4 2-4H18c2 0 3-1.6 3-3.5C21 6.5 17 3 12 3Z"/><path d="M7 13h.1M9 8.5h.1M14 7h.1M17.5 10h.1" stroke-width="2.8"/>',16)}
   外观<span data-look-label></span>${chevron}
  </button>
  <details data-more-settings>
   <summary>${icon('<path d="M3 6h4m4 0h10M3 18h10m4 0h4"/><circle cx="9" cy="6" r="2.2"/><circle cx="15" cy="18" r="2.2"/>',16)}更多设置${icon('<path d="m6 9 6 6 6-6"/>',16)}</summary>
   <div data-native-forward hidden>原生支持 · 无需补丁</div>
   <details data-vertex-patch hidden>
    <summary>转发补丁<span data-patch-state role="status">待验证</span>${icon('<path d="m6 9 6 6 6-6"/>',16)}</summary>
    <small data-patch-note></small>
    <small>适用于酒馆 1.13.0–1.19.1。</small>
    <div data-termux hidden>
     <div class="line"><b>安卓 · Termux</b><button type="button" data-termux-show aria-expanded="false">查看安装命令</button></div>
     <textarea hidden readonly aria-label="Termux 安装命令" spellcheck="false" rows="4"></textarea>
     <div class="patch-actions">
      <button type="button" class="primary" data-termux-copy>复制安装命令</button>
      <button type="button" data-termux-remove>复制卸载命令</button>
     </div>
     <small data-termux-status role="status">在 Termux 新会话中粘贴并回车，成功后重启酒馆。</small>
     <button type="button" data-termux-other aria-expanded="false">改用文件选择</button>
    </div>
    <div data-file-install>
    <small data-v-hint hidden>选中 SillyTavern 后点「选择文件夹」。</small>
    <div data-v-path class="patch-path" hidden><span data-v-root>SillyTavern › src › endpoints › backends</span><br><b>chat-completions.js</b></div>
    <small data-v-status role="status"></small>
    <small data-v-download role="status" aria-atomic="true"></small>
    <div class="patch-actions">
     <button type="button" data-v-folder hidden>选择酒馆文件夹</button>
     <button type="button" data-v-pick>选择文件安装</button>
     <label class="patch-import" data-v-import hidden><span>系统选文件 · 生成副本</span><input type="file" data-v-input aria-label="系统选文件生成副本"></label>
     <button type="button" data-v-cancel hidden>取消</button>
     <button type="button" data-v-apply hidden></button>
     <button type="button" data-v-backup hidden>下载上次备份</button>
    </div>
    <small data-v-help hidden>没有弹窗？请用独立浏览器打开同一酒馆地址。安卓可试新版 Chrome。</small>
    </div>
   </details>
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
   <label class="switch">小狗战报<input type="checkbox" role="switch" data-battle-toggle></label>
   <label class="switch">版本更新提醒<input type="checkbox" role="switch" data-update-notices></label>
   <label class="switch" data-option>流式请求附加用量统计<input type="checkbox" role="switch" data-k="usage"></label>
   <small data-usage-note>缺少统计时可开启流式用量。若中转报错，请关闭此项。软目标可能超出，不会截断正文。</small>
   <label class="alias">额外模型 ID
    <input type="text" placeholder="可选，填写完整模型名" data-k="alias" autocomplete="off">
   </label>
   <small>OpenAI / 自定义 / OpenRouter / Vertex AI · v${version}</small>
  </details>
 </main>
 <section data-picker hidden aria-labelledby="pt-page-name">
  <div class="picker-head"><button type="button" data-return>‹ 返回</button><h3 id="pt-page-name"></h3></div>
  <div data-choices></div>
  <div data-appearance hidden>
   <div role="group" aria-label="显示模式" class="scheme">
    <button type="button" data-mode="light">${icon('<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',16)}日间</button>
    <button type="button" data-mode="dark">${icon('<path d="M20.5 14A9 9 0 0 1 10 3.5 9 9 0 1 0 20.5 14Z"/><path d="M17 3v5m-2.5-2.5h5"/>',16)}夜间</button>
    <button type="button" data-mode="auto">${icon('<rect x="2" y="4" width="20" height="14" rx="3"/><path d="M8 21h8m-4-3v3"/>',16)}跟随系统</button>
   </div>
   <h3>主题配色</h3>
   <div role="group" aria-label="主题配色" class="swatches"></div>
   <h3>悬浮球</h3>
   <div class="photo">
    <div class="puppy-art" aria-hidden="true"><img alt="" src="${puppy}" draggable="false"></div>
    <input hidden type="file" accept="image/png,image/jpeg,image/webp" data-photo-file>
    <button type="button" data-photo-pick>更换图片</button>
    <button type="button" data-photo-reset>恢复</button>
   </div>
   <small data-photo-note role="status"></small>
   <label class="switch">自动贴边<input type="checkbox" role="switch" data-dock></label>
   <small>松手后吸附到较近的一侧，空闲时淡化。</small>
  </div>
  <div data-tag-settings hidden>
   <div class="manual-tag">
    <label for="pt-tag">手动指定</label>
    <div class="line">
     <input id="pt-tag" placeholder="例：story-record" autocomplete="off" autocapitalize="off" spellcheck="false" aria-describedby="pt-tag-help">
     <button type="button" data-use-tag>保存并使用</button>
    </div>
    <small id="pt-tag-help" role="status">填写标签名，或直接粘贴开始标签。</small>
   </div>
   <div data-saved-tags hidden>
    <h3>已保存标签</h3>
    <div data-tag-list></div>
   </div>
   <h3>本次候选</h3>
   <div data-candidates></div>
   <small>点选候选即可保存并使用。切换从下一次生成生效。</small>
  </div>
 </section>
 <section data-journal hidden aria-label="统计报告">
  <div class="line"><button data-journal-back>‹ 返回</button><h3>统计报告</h3><button data-journal-gear>设置</button></div>
  <div data-journal-body></div>
 </section>
 <section data-archive hidden>
  <div class="line"><button data-back>‹ 返回</button><h3>生成记录</h3><button data-clear>清空记录</button></div>
  <div class="nums archive-tabs"><button data-recent aria-pressed="true">最近记录</button><button data-journal-open aria-pressed="false">统计报告</button><button data-compare aria-pressed="false">方案对比</button><button data-advice aria-pressed="false">小狗建议</button></div>
  <small data-memory></small><div data-list></div>
 </section>
</section>`;
const activity = trackActivity(context,base,host);
if (upgrade) ctx.saveSettingsDebounced();
const journal = mountJournal(panel,activity,context,base.reportId);
const ui = mountFloating(host, panel,journal);
const timings = mountTimings(panel);
// Only runtime receipts from this page count. A copied command or a saved file
// does not tell us which backend is running.
const patchReceipts = new Map();
const patchState = $p('[data-patch-state]');
const patchNote = $p('[data-patch-note]');
let patchSource, patchPassive;
function showPatchState() {
    const receipt = patchReceipts.get(patchSource);
    patchState.textContent = receipt ? '已检测到补丁' : '待验证';
    patchState.dataset.receipt = receipt || '';
    patchNote.textContent = receipt === 'sent' ? '已收到当前渠道的转发回执，无需重复安装。'
        : receipt === 'skip' ? '补丁已响应，本次参数未匹配，请检查注入方式。'
        : !s.monitor ? '开启「读取用量统计」后，可在聊天时验证补丁。'
        : patchPassive || ['off','prompt','preset'].includes(s.mode) ? '当前配置不发送思考档位，无法验证补丁。'
        : '重启酒馆后正常聊天，收到补丁回执即可确认。';
}
mountVertexInstaller($p('[data-vertex-patch]'), () => {
    patchReceipts.clear();
    showPatchState();
});
mountTermux($p('[data-termux]'));
const timingToggle = $p('[data-times-toggle]');
timingToggle.onclick = () => {
    const box = $p('#pt-times');
    box.hidden = !box.hidden;
    timingToggle.setAttribute('aria-expanded',String(!box.hidden));
    timingToggle.querySelector('span').textContent = box.hidden ? '展开' : '收起';
    if (!box.hidden) box.scrollIntoView({block:'nearest'});
};
const guard = stallGuard(() => SillyTavern.getContext(), () => s.resume && s.monitor && s.mode !== 'off');
let displayed, diagnostic;
const battle = $p('[data-battle]');
const battleToggle = $p('[data-battle-toggle]');
battleToggle.checked = base.battle !== false;
battleToggle.onchange = () => {
    base.battle = battleToggle.checked;
    renderBattle(battle, base.battle && displayed && !active ? diagnostic : null);
    ctx.saveSettingsDebounced();
};
const copy = $p('[data-copy]');
copy.onclick = () => {
    if (diagnostic) return copyDiagnosis(copy, diagnostic);
    const cfg = context().chatCompletionSettings ?? {};
    const profile = profileFor(context());
    const passive = observeOnly(cfg);
    const activeConfig=effectiveSettings(s);
    copyDiagnosis(copy, {
        idle:true, openai:cfg.chat_completion_source === 'openai', openrouter:isOpenRouter(cfg), family:modelFamily(profile?.model), vertex:cfg.chat_completion_source === 'vertexai',
        mode:passive ? 'observe' : s.mode, monitor:s.monitor, transport:s.transport, openaiTransport:s.openaiTransport, protect:activeConfig.preserve, protection:passive ? 'check' : activeConfig.protection,
    });
};
const saveRow = historyPanel(panel, deleted => {
    if (displayed && (deleted == null || deleted === displayed)) reset();
},()=>connectionFor(context()),()=>battleToggle.checked);
let options = [];
let recognized = '';
let tagStatus = '待识别';
function showTag() {
    const el = $p('[data-page=tagMode] span');
    const text = s.tagMode === 'manual' ? '手动 · ' + s.tagName : '自动 · ' + (recognized || tagStatus);
    if (el.textContent !== text) el.textContent = el.title = text;
    const pure=s.mode==='params';
    const check = pure || s.protection === 'check';
    $p('.pt-composition').hidden=pure;
    $p('[data-k=composition]').disabled = check;
    $p('#pt-footer-note').textContent = pure ? '' : check ? '仅统计时暂停使用思维链锁。'
        : !s.composition ? ''
        : s.tagMode === 'manual' ? '从 <'+s.tagName+'> 开始，逐项写完再进入正文。'
        : '跟随本轮预设。没有唯一标签时跳过，可在「标签识别」里手动指定。';
}
const independent = $p('[data-independent]');
const forget = $p('[data-forget]');
function showProfile() {
    const p = memory.current;
    independent.checked = !!base.independent;
    $p('[data-profile]').hidden = !independent.checked;
    $p('[data-profile-name]').textContent = p ? p.preset + ' · ' + channelName(p) + '\n' + p.model : '当前使用通用配置';
    $p('[data-profile-note]').textContent = p
        ? (memory.saved ? '已独立保存。' : '更改后按预设、模型和渠道保存。') + '自动续写、统计开关和额外模型 ID 共用。'
        : '选择聊天补全预设和模型后，可分别记住设置。';
    forget.hidden = !memory.saved;
}
function observeOnly(cfg) {
    if (tauri && tauriObserveOnly(cfg)) return true;
    const source = cfg?.chat_completion_source;
    if (!['openai','custom'].includes(source) && !(tauri && source === 'vertexai')) return false;
    const model = cfg[source + '_model'];
    const params = tauri && cfg.additional_parameters_by_source ? cfg.additional_parameters_by_source[source] ?? {} : null;
    const data = {chat_completion_source:source, model, custom_url:cfg.custom_url,
        custom_include_body:params ? params.include_body : cfg.custom_include_body,
        custom_exclude_body:params ? params.exclude_body : cfg.custom_exclude_body,
        additional_parameters:cfg.additional_parameters?.[source]};
    return requestSettings(data,{...s,monitor:true},yaml,backend())?.mode === 'observe';
}
function sync() {
    showProfile();
    showTag();
    const cfg = context().chatCompletionSettings;
    const vertex = cfg?.chat_completion_source === 'vertexai';
    const router = isOpenRouter(cfg);
    const native = cfg?.chat_completion_source === 'openai';
    const support = backend();
    const managed = !router && (vertex || native || cfg?.chat_completion_source==='custom');
    const builtin = managed && (support === 'native' || support === 'tauri');
    const passive = observeOnly(cfg);
    $p('[data-vertex-patch]').hidden = tauri || !managed || support !== 'legacy';
    const banner = $p('[data-native-forward]');
    banner.hidden = !managed || support === 'legacy' || (tauri && passive);
    banner.textContent = tauri ? 'TT 酒馆 · 无需补丁' : builtin ? '原生支持 · 无需补丁' : '未识别新版转发功能，请刷新酒馆。';
    patchSource = cfg?.chat_completion_source;
    patchPassive = passive;
    showPatchState();
    const pure=s.mode==='params';
    const model=vertex ? cfg.vertexai_model : native ? cfg.openai_model
        : cfg?.chat_completion_source==='openrouter' ? cfg.openrouter_model : cfg?.custom_model;
    const effort=tauri && vertex ? 'LOW' : effortFor(model,s).toUpperCase();
    const helium=$p('[data-page=helium]');
    helium.hidden=passive || (tauri && vertex) || modelFamily(model)!=='Helium' || ['off','prompt','preset'].includes(s.mode);
    helium.querySelector('span').textContent=effort;
    const budget = ['soft','prompt'].includes(s.mode);
    $p('[data-page=mode]').disabled = passive;
    $p('[data-page=mode] span').textContent = passive ? (s.monitor ? '仅统计' : '统计已关闭') : modes.find(([k])=>k===s.mode)[1];
    const route = $p('[data-page=transport]');
    route.hidden = passive || ['off','prompt','preset'].includes(s.mode);
    route.disabled = vertex || router;
    route.querySelector('span').textContent = native ? routes[s.openaiTransport] : vertex ? routes.vertex : router ? routes.openrouter : routes[s.transport];
    $p('[data-route-note]').textContent = managed && support === 'unknown' ? '暂时只统计用量，请刷新酒馆确认版本。'
        : tauri && tauriObserveOnly(cfg) ? '当前接口格式仅支持统计。'
        : passive ? '当前模型或附加参数仅支持统计。可在「更多设置」中开关统计或指定额外模型 ID。' : [
        s.mode === 'direct' ? '直接按预设开篇，保留可见栏目。' : '',
        s.mode === 'preset' ? (s.preserve ? '沿用酒馆原有思考设置。' : '未启用篇幅保护，当前只观察请求。')
        : s.mode === 'prompt' ? '只用提示词控制软目标，不注入调低参数。'
        : s.mode === 'off' ? '' : builtin ? '请求 '+effort+'，使用酒馆原生转发。'+(vertex ? '' : '实际效果取决于中转支持。')
        : vertex ? '请求 '+effort+'。酒馆支持该模型的思考档位时无需补丁。'
        : native ? (s.openaiTransport==='google' ? '谷歌模式需要转发补丁和中转支持。' : '请求 '+effort+'。酒馆可能过滤档位，可安装转发补丁。')
        : router ? '请求 '+effort+'，推理摘要沿用酒馆设置。'
        : s.transport === 'google' ? '请求 '+effort+'，需中转支持 extra_body。'+(pure?'':'不请求推理摘要。') : '请求 '+effort+'，需要中转支持。',
    ].filter(Boolean).join(' ');
    $p('[data-soft]').hidden = passive || s.mode === 'off';
    $p('[data-budget]').hidden = !budget;
    $p('[data-preserve]').hidden=pure;
    $p('[data-page=protection]').hidden=pure;
    $p('[data-length]').hidden = !pure && !s.preserve;
    $p('[data-tag]').hidden = !pure && !s.preserve;
    $p('[data-page=protection] span').textContent = protections.find(([value]) => value === s.protection)[1];
    $p('[data-protect-note]').textContent = pure ? '按预设调整统计目标，只核对字数和标签。切回原模式可恢复篇幅保护和思维链锁。'
        : s.protection === 'check' ? '仅统计，不追加篇幅要求。'
        : s.words === 0 ? '仅保留预设原有篇幅，不追加字数。'
        : s.protection === 'full' ? '预设要求更多字数时，采用更高的目标。' : '按预设调整本轮目标，同名分段合计字数。';
    $p('[data-zero]').hidden = s.budget !== 0;
    $p('[data-usage-note]').hidden = $p('[data-option]').hidden = pure || passive || native || !s.monitor || s.mode === 'off' || vertex || router;
    $p('.resume').hidden = passive || !s.monitor || s.mode === 'off';
    $p('[data-resume-note]').hidden = passive || !s.resume || !s.monitor || s.mode === 'off';
    for (const field of panel.querySelectorAll('[data-k]')) {
        if (field.type === 'checkbox') field.checked = s[field.dataset.k];
        else field.value = s[field.dataset.k];
    }
    for (const btn of panel.querySelectorAll('[data-n]')) btn.setAttribute('aria-pressed', String(+btn.dataset.n === s.budget));
}
let generation = 0;
let timer;
let active = false;
function reset() {
    active = false;
    displayed = diagnostic = null;
    generation++;
    clearInterval(timer);
    const off = s.mode === 'off' || !s.monitor;
    ui.state(off ? 'off' : 'idle');
    ui.live(null);
    timings(null);
    renderBattle(battle, null);
    $p('[data-sent]').textContent = '';
    $p('[data-phase]').textContent = s.mode === 'off' ? '已关闭' : s.monitor ? '等待请求' : '统计已关闭';
    for (const k of ['stats','reason','first','time']) $p('[data-'+k+']').textContent = '—';
    $p('[data-model-route]').hidden = true;
    for (const k of ['result','extra','status','preset','estimate']) $p('[data-'+k+']').textContent = '';
    const budget = ['soft','prompt'].includes(s.mode) && !observeOnly(context().chatCompletionSettings);
    $p('[data-target]').textContent = budget ? ' / ' + s.budget : '';
    $p('[data-bar]').style.width = '0%';
    $p('[data-length-report]').hidden = true;
    $p('.track').hidden = !budget || s.budget === 0;
}
function changed() {
    guard.cancel();
    if (!s.monitor) { s.usage = false; s.resume = false; }
    memory.save();
    sync();
    if (active && s.monitor && s.mode !== 'off') {
        $p('[data-route-note]').textContent = '更改从下一次请求生效，统计仍显示当前回复。';
    } else reset();
    ctx.saveSettingsDebounced();
}
panel.addEventListener('change', e => {
    const field = e.target;
    const k = field.dataset.k;
    if (!Object.hasOwn(defaults, k)) return;
    s[k] = field.type === 'checkbox' ? field.checked : field.value.trim();
    if (['budget','words'].includes(k)) Object.assign(s, normalize(s));
    changed();
});
const picker = $p('[data-picker]');
const card = $p('#puppy-panel');
mountUpdates(ctx,base,$p('[data-update-notices]'),!!stable,()=>active || !card.hidden);
let opener, previousScroll;
function returnToMain() {
    picker.hidden = true;
    $p('main').hidden = false;
    card.scrollTop = previousScroll;
    opener?.focus({preventScroll:true});
}
$p('[data-return]').onclick = returnToMain;
function chooseTag(tag, close = true) {
    if (tag !== null) {
        tag = tagLibrary.add(tag);
        if (!tag) {
            $p('#pt-tag-help').textContent = '请输入有效标签名，最多 48 字，不含空格或属性。';
            tagInput.setAttribute('aria-invalid','true');
            tagInput.focus();
            return;
        }
    }
    s.tagMode = tag ? 'manual' : 'auto';
    if (tag) s.tagName = tag;
    recognized = '';
    tagStatus = '待识别';
    if (active) $p('[data-route-note]').textContent = '更改从下一次请求生效，统计仍显示当前回复。';
    memory.save();
    showProfile();
    showTag();
    ctx.saveSettingsDebounced();
    if (close) returnToMain();
}
const isActiveTag = name => s.tagMode === 'manual' && s.tagName.toLowerCase() === name.toLowerCase();
function renderSavedTags() {
    const list = $p('[data-tag-list]');
    list.replaceChildren();
    $p('[data-saved-tags]').hidden = !tagLibrary.items.length;
    for (const name of tagLibrary.items) {
        const row = document.createElement('div');
        const use = document.createElement('button');
        const remove = document.createElement('button');
        use.type = remove.type = 'button';
        use.textContent = name;
        use.setAttribute('aria-pressed',String(isActiveTag(name)));
        use.onclick = () => chooseTag(name);
        remove.setAttribute('aria-label','删除标签 '+name);
        remove.title = '删除标签';
        remove.innerHTML = icon('<path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>',16);
        remove.onclick = () => {
            const confirm = document.createElement('button');
            const cancel = document.createElement('button');
            confirm.type = cancel.type = 'button';
            confirm.textContent = isActiveTag(name) ? '删除并切回自动' : '确认删除';
            confirm.className = 'tag-delete';
            cancel.textContent = '取消';
            cancel.onclick = () => { row.replaceChildren(use,remove); remove.focus(); };
            confirm.onclick = () => {
                tagLibrary.remove(name);
                if (isActiveTag(name)) chooseTag(null,false);
                else ctx.saveSettingsDebounced();
                refreshTags();
            };
            const label = document.createElement('span');
            label.textContent = name;
            row.replaceChildren(label,confirm,cancel);
            cancel.focus({preventScroll:true});
        };
        row.append(use,remove);
        list.append(row);
    }
}
function renderCandidates() {
    const list = $p('[data-candidates]');
    list.replaceChildren();
    const candidates = options.filter(name=>!tagLibrary.has(name));
    if (!candidates.length) list.textContent = options.length ? '本次候选均已保存。' : '暂无候选，生成一条后再查看。';
    for (const option of candidates) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = option;
        btn.setAttribute('aria-pressed', String(isActiveTag(option)));
        btn.onclick = () => chooseTag(option);
        list.append(btn);
    }
}
const tagInput = $p('#pt-tag');
const tagHelp = $p('#pt-tag-help').textContent;
tagInput.oninput = () => {
    tagInput.removeAttribute('aria-invalid');
    $p('#pt-tag-help').textContent = tagHelp;
};
$p('[data-use-tag]').onclick = () => chooseTag(tagInput.value);
function refreshTags() {
    const manual = s.tagMode === 'manual';
    tagInput.value = manual && !tagLibrary.has(s.tagName) ? s.tagName : '';
    tagInput.oninput();
    $p('[data-choice=auto]')?.setAttribute('aria-pressed', String(!manual));
    renderSavedTags();
    renderCandidates();
}
tagInput.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); $p('[data-use-tag]').click(); }
});
for (const row of panel.querySelectorAll('[data-page]')) row.onclick = () => {
    opener = row;
    previousScroll = card.scrollTop;
    const field = row.dataset.page;
    const setting = field==='transport' && context().chatCompletionSettings?.chat_completion_source==='openai' ? 'openaiTransport' : field;
    const tags = field === 'tagMode';
    const appearance = field === 'appearance';
    $p('[data-appearance]').hidden = !appearance;
    const entries = appearance ? [] : tags ? [['auto','自动识别','跟随当前预设，用回复中的可见标签核对。']]
        : {mode:modes,transport:transports,protection:protections,helium:heliumLevels}[field];
    $p('#pt-page-name').textContent = {appearance:'外观',tagMode:'标签识别',mode:'思考控制',transport:'参数注入方式',protection:'保护强度',helium:'Helium 档位'}[field];
    $p('[data-tag-settings]').hidden = !tags;
    if (tags) refreshTags();
    const list = $p('[data-choices]');
    list.replaceChildren();
    for (const [value,name,description] of entries) {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.choice = value;
        button.setAttribute('aria-pressed', String(s[setting] === value));
        const badge = value === 'soft' || value === 'standard' ? '<span class="recommended">推荐</span>' : '';
        button.innerHTML = `<div><b>${name}</b>${badge}<small>${description}</small></div>${icon('<path d="m5 12 4 4L19 6"/>',20)}`;
        button.onclick = () => {
            if (tags) return chooseTag(null);
            if (s[setting] !== value) { s[setting] = value; changed(); }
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
function refreshProfile(force = false) {
    const p = profileFor(context());
    if (!force && p?.id === memory.current?.id) {
        // TT can change the API format or body overrides without changing the profile.
        if (tauri) sync();
        return;
    }
    if (base.independent || force) guard.cancel();
    memory.select(p);
    options = [];
    recognized = '';
    tagStatus = '待识别';
    sync();
    if (!active && (base.independent || force)) reset();
    if (!picker.hidden && !$p('[data-tag-settings]').hidden) refreshTags();
}
independent.onchange = () => {
    memory.toggle(independent.checked);
    refreshProfile(true);
    ctx.saveSettingsDebounced();
};
forget.onclick = () => {
    memory.forget();
    refreshProfile(true);
    ctx.saveSettingsDebounced();
};
sync();
reset();
host.addEventListener('puppy-open', () => refreshProfile());
for (const event of ['CHATCOMPLETION_SOURCE_CHANGED','CHATCOMPLETION_MODEL_CHANGED','SETTINGS_LOADED','APP_READY']) {
    if (ctx.eventTypes[event]) ctx.eventSource.on(ctx.eventTypes[event], () => { refreshProfile(); sync(); });
}
document.addEventListener('change', event => {
    if (['model_openai_select','custom_model_id','custom_api_url_text','vertexai_region','model_vertexai_select','model_openrouter_select'].includes(event.target.id)) refreshProfile();
});
for (const event of ['OAI_PRESET_CHANGED_AFTER','PRESET_CHANGED','CHAT_CHANGED']) {
    if (ctx.eventTypes[event]) ctx.eventSource.on(ctx.eventTypes[event], () => {
        refreshProfile();
        options = [];
        recognized = '';
        tagStatus = '待识别';
        showTag();
        if (!picker.hidden) renderCandidates();
    });
}

function replyConfig(data, passive) {
    const settings = base.independent ? memory.resolve(profileFor(context(),data)) : s;
    if (passive || (tauri && tauriObserveOnly(data))) {
        if (!settings.monitor || settings.mode === 'off') return;
        return {...effectiveSettings(settings),mode:'observe',protection:'check',usage:false,resume:false,composition:false};
    }
    return requestSettings(data,settings,yaml,backend());
}
const replies = trackReplies(ctx, window, observeReply, missedReply, () => s.monitor && s.mode !== 'off');
ctx.eventSource.on(ctx.eventTypes.CHAT_COMPLETION_SETTINGS_READY, data => {
    const copied = !replies.claim(data);
    if (copied && !replies.copied(data)) return;
    const config = replyConfig(data, copied);
    if (!config) return;
    refreshProfile();
    sync();
    if (config.mode !== 'observe') reset();
    if (config.monitor) {
        const signal = data.stream ? context().streamingProcessor?.abortController?.signal : undefined;
        if (!replies.expect(data, signal, copied)) missedReply();
    }
    if (config.mode === 'observe') return;
    const vertexMenu=data.chat_completion_source==='vertexai' ? document.getElementById('model_vertexai_select') : null;
    options = tagCandidates(data.messages,compositionEnabled(config));
    recognized = '';
    tagStatus = options.length > 1 ? options.length + ' 个候选' : options.length ? '待确认 ' + options[0] : '待识别';
    showTag();
    if (!picker.hidden && !$p('[data-tag-settings]').hidden) renderCandidates();
    const note = prepare(data, config, yaml, undefined, vertexMenu);
    $p('[data-status]').textContent = data.model + ' · ' + note;
});

const seconds = value => value == null ? '—' : value.toFixed(1) + ' 秒';
function draw(r, now, done) {
    if (r.protect && r.tagMode === 'auto') {
        const next = r.ambiguous ? '' : r.matchedTag || '';
        if ((r.ambiguous && tagStatus !== '多个匹配') || next !== recognized || done) {
            recognized = next;
            tagStatus = r.ambiguous ? '多个匹配' : done ? '未识别' : '待识别';
            if (!r.tagOptions.length && (r.ambiguous || next)) {
                options = r.matches || [next];
                if (!picker.hidden && !$p('[data-tag-settings]').hidden) renderCandidates();
            }
            showTag();
        }
    }
    diagnostic = snapshot(r, now);
    diagnostic.status = phase(r,done);
    const route = routeSummary(diagnostic);
    const routeLine = $p('[data-model-route]');
    routeLine.hidden = !route || (!done && !route.warning);
    if (!routeLine.hidden) {
        const label = route.title + ' · ' + route.detail;
        if (routeLine.textContent !== label) routeLine.textContent = label;
        routeLine.classList.toggle('pt-route-warning', !!route.warning);
    }
    timings(r);
    const warn = route?.warning || r.failure || r.error || r.statsLost || r.unconfirmed || ['length','content_filter'].includes(r.finish);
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
    $p('[data-result]').textContent = route?.warning ? '标识异常，暂不评分' : compare(r, done).replace('下方流式用量','流式用量');
    $p('.track').hidden = estimate != null || !(r.target > 0);
    if (r.target > 0 && r.thoughts != null) {
        $p('[data-bar]').style.width = Math.min(100, 100 * r.thoughts / r.target) + '%';
    }
    $p('[data-reason]').textContent = seconds(r.reasoningAt);
    $p('[data-first]').textContent = seconds(r.first);
    $p('[data-time]').textContent = seconds(now);
    const info = [];
    if (r.localAt != null && r.first == null) info.push('酒馆出字约 ' + seconds(r.localAt) + '（本地观察）');
    if (r.localDone) info.push('本地统计输出 ' + r.outputChars + ' 字');
    if (r.localDone && r.protect) info.push('按酒馆收到的正文核对预设');
    if (r.candidates != null) info.push('候选输出 ' + r.candidates + ' tokens');
    const report = done && fullReport(r, phase(r, true));
    $p('[data-preset]').textContent = report ? '' : presetCheck(r,done);
    const box = $p('[data-length-report]');
    box.hidden = !report;
    if (report) {
        box.classList.toggle('passed', !!report.passed);
        $p('[data-amount]').textContent = report.amount;
        $p('[data-detail]').textContent = report.detail;
        $p('[data-progress]').hidden = report.percent == null;
        if (report.percent != null) {
            $p('[data-percent]').textContent = report.percent + '%';
            $p('[data-fill]').style.width = report.percent + '%';
        }
    }
    if (r.total != null) info.push('输出总计 ' + r.total + ' tokens');
    if (live.label === '已停顿') {
        info.push('已 ' + Math.floor(now - r.last) + ' 秒无新进度');
    }
    if (done && r.stream && r.first != null) info.push('首字后 ' + seconds(now - r.first));
    $p('[data-extra]').textContent = info.join(' · ');
}

// Stop only the statistics reader if ST has already finished consuming its
// independent branch. Give trailing usage frames a chance to arrive first.
async function observeUsage(response, r, elapsed, proc, signal, id) {
    const stop = new AbortController();
    let finishedAt;
    const watchdog = proc && setInterval(() => {
        if (signal.aborted || proc.isStopped) stop.abort();
        else if (proc.isFinished || SillyTavern.getContext().streamingProcessor !== proc || id !== generation) {
            finishedAt ??= elapsed();
            if (elapsed() - finishedAt >= 1) stop.abort();
        }
    }, 250);
    try {
        await readUsage(response.clone(), r, elapsed, stop.signal);
        if (stop.signal.aborted || (r.first == null && (r.localAt != null || proc?.result?.trim()))) r.statsLost = true;
    } catch {
        // A failed clone/decoder does not imply that the original request failed.
        r.statsLost = true;
    } finally {
        clearInterval(watchdog);
    }
    if (!r.statsLost) return;
    // Keep sampling this specific processor while its original stream runs.
    while (proc && !signal.aborted && !proc.isFinished && !proc.isStopped && id === generation &&
        SillyTavern.getContext().streamingProcessor === proc) {
        await new Promise(resolve => setTimeout(resolve, 250));
    }
    if (signal?.aborted || proc?.isStopped) {
        r.failure = proc?.isStopped ? '酒馆流中断' : '已停止';
        return;
    }
    if (!proc?.isFinished || !proc.result?.trim()) return;
    r.localDone = true;
    r.outputChars = 0;
    r.partialTag = '';
    countOutput(r,proc.result,true);
    if (!r.protect) return;
    // Recount once, from the start, without duplicating partially parsed text.
    const local = {tagMode:r.tagMode, tagName:r.tagName, tagOptions:r.tagOptions};
    countPreset(local, proc.result);
    for (const key of ['chars','sections','closed','malformed','ambiguous','matchedTag','matches']) r[key] = local[key];
}

function missedReply() {
    if (!s.monitor || s.mode === 'off') return;
    $p('[data-phase]').textContent = '未跟踪到正文请求';
    $p('[data-result]').textContent = '本轮统计不可用，请刷新酒馆后重试。';
}

function observeReply(d, signal, request, {passive:onlyObserve, local} = {}) {
    const profile = connectionFor(context(),d);
    const s = replyConfig(d, onlyObserve);
    if (!s?.monitor) return;
    const passive = s.mode === 'observe';
    const effective = withPresetMinimum(s,d.messages,d.type);
    const {hint, sent, controlSent,footerSent} = passive ? {} : inspectHints(d.messages,effective);
    const at = Date.now() - Math.round((local?.duration ?? 0) * 1000);
    const r = { id: at + '-' + Math.random().toString(36).slice(2), at, stream: !!d.stream,
        profileId:profile?.id, channelId:profile?.channelId, tauri:tauri && (local != null || tauriObserveOnly(d)),
        mode: s.mode, family: passive ? undefined : modelFamily(d.model),
        // Observe-only requests may replace the model in the user's additional body.
        modelRoute: startRoute(passive ? undefined : d.model),
        nativeForward:s.nativeForward === true,
        openai:d.chat_completion_source === 'openai', openrouter:isOpenRouter(d), vertex: d.chat_completion_source === 'vertexai',
        requested: d.chat_completion_source === 'custom' && !isOpenRouter(d) && d.stream && s.usage,
        outputChars: 0, hintSent:!!(hint && sent), outputUnits: 0, route: routeOf(d,s,yaml), tagName:s.tagName, protect: s.preserve,
        tagMode:s.tagMode, tagOptions:tagCandidates(d.messages,compositionEnabled(s)),
        composition:footerSent,
        protection:s.protection, words: s.preserve ? effective.words : 0,
        target: controlSent && ['soft','prompt'].includes(s.mode) ? s.budget : null };
    if (!['observe','prompt','skip'].includes(r.route)) r.effort=effortFor(d.model,s);
    const tag=d.puppy_openai;
    r.openaiMarked=!!tag && tag.source===d.chat_completion_source && tag.model===d.model && tag.effort===r.effort && tag.route===r.route;
    let routeLabel = routeText(r);
    if (passive) $p('[data-status]').textContent = local ? channelName(r) + ' · 按收到的正文统计' : channelName(r) + ' · 仅统计 · 未修改请求';
    if (r.route === 'skip' || (hint && !sent)) {
        const hintStatus = !hint ? '未追加提示词' : sent ? '提示词已写入' : '提示词未确认';
        const notes = $p('[data-status]').textContent.split(' · ').slice(1)
            .filter(note => /跳过|阻止|冲突|解析失败/.test(note));
        $p('[data-status]').textContent = [d.model,routeLabel,hintStatus,...notes].join(' · ');
        if (hint && !sent) routeLabel += ' · 提示词未确认';
    }
    if (hint && !sent) r.hintMissing = true;
    const reportTicket = local ? undefined : activity.begin(d);
    const check = passive ? undefined : guard.arm(r, d, signal);
    const progress = r.stream ? trackOutput(context, signal) : undefined;
    const proc = progress ? context().streamingProcessor : undefined;
    const id = ++generation;
    active = true;
    const modeName = r.mode === 'observe' ? '仅统计' : modes.find(([k])=>k===r.mode)?.[1];
    const showRequest = () => {
        $p('[data-sent]').textContent = '本轮请求 · ' + modeName + (r.target == null ? '' : ' ' + r.target)
            + ' · ' + routeLabel + (r.stream ? ' · 流式' : ' · 非流式')
            + (r.protect && r.mode !== 'observe' ? ' · ' + protectionNames[r.protection] + (r.words ? ' ' + r.words + ' 字' : '') : '')
            + (r.composition ? ' · 内置思维链锁' : '');
    };
    showRequest();
    const start = performance.now();
    const elapsed = () => local?.duration ?? (performance.now() - start) / 1000;
    let finishDisplay;
    try { finishDisplay = observeDisplay(SillyTavern.getContext(), signal, r, elapsed); } catch { /* timing is optional */ }
    clearInterval(timer);
    renderBattle(battle, null);
    draw(r, 0, false);
    timer = setInterval(() => {
        if (id === generation) {
            const now = elapsed();
            progress?.(r, now);
            check?.(now);
            draw(r, now, false);
        }
    }, 250);
    async function readResponse(response) {
        r.headersAt = elapsed();
        const result=forwardingResult(r,response);
        if (id === generation && response.ok && !r.nativeForward && !r.openrouter && (r.route === 'vertex' || r.openaiMarked)) {
            const source = r.vertex ? 'vertexai' : r.openai ? 'openai' : 'custom';
            patchReceipts.set(source, result);
            if (source === patchSource) showPatchState();
        }
        if (result) {
            r.forwarded=result==='sent';
            r.forwardSkipped=result==='skip';
            if (id===generation) {
                routeLabel=routeText(r)+(r.hintMissing?' · 提示词未确认':'');
                showRequest();
                const note=$p('[data-status]');
                note.textContent=note.textContent.replace('转发未确认',r.forwarded?'后端已转发':'后端参数未匹配');
            }
        }
        if (!response.ok) r.failure = 'HTTP ' + response.status;
        else await observeUsage(response, r, elapsed, proc, signal, id);
    }
    function readLocal() {
        r.localAt = local.localAt;
        r.localDone = true;
        r.statsLost = true;
        countOutput(r,local.text,true);
        if (r.protect) countPreset(r,local.text);
    }
    const observation = local ? Promise.resolve().then(readLocal) : request.then(readResponse, error => {
        r.failure = signal?.aborted || error?.name === 'AbortError' ? '已停止' : '请求中断';
    });
    observation.catch(() => {
        r.statsLost = true;
    }).finally(async () => {
        countOutput(r,'',true);
        const duration = elapsed();
        if (id === generation) clearInterval(timer);
        const displayDone = finishDisplay?.();
        if (r.handover) await r.handover;
        if (id === generation) {
            active = false;
            displayed = r.id;
            draw(r, duration, true);
        }
        await displayDone;
        const row = snapshot(r,duration);
        if (id === generation) {
            diagnostic = row;
            timings(r);
            if (battleToggle.checked) renderBattle(battle, row);
        }
        saveRow(row);
        if (!local) activity.complete(reportTicket,row);
    });
}
