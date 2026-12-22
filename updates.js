export const version = '2.9.2';
const day = 86400000;
const changes = [
    ['🐶 小狗战报优化', '简化战报文案，新增 PVP 耗时与原生思考压制结果展示，优化小狗头像显示。'],
    ['🔧 TT 酒馆适配', '优化普通聊天的请求识别，修复部分情况下统计面板一直显示「等待请求」的问题。'],
    ['🧩 插件兼容性优化', '优化与其他插件的兼容性，修复部分情况下因请求重试或后台接管导致思考用量和耗时无法正常统计的问题。'],
    ['📢 新增版本更新提醒', '酒馆内将弹窗提醒插件更新，更新后可查看本次更新内容。可在「更多设置」中关闭提醒。'],
];

// Ask the host about the installed checkout. No direct GitHub call or automatic update.
export async function checkVersion(ctx, name) {
    const { extensionTypes } = await import('/scripts/extensions.js');
    const type = extensionTypes?.['third-party/' + name];
    if (!['global','local'].includes(type)) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
        const response = await fetch('/api/extensions/version', {
            method:'POST', headers:ctx.getRequestHeaders(),
            body:JSON.stringify({extensionName:name, global:type === 'global'}),
            signal:controller.signal,
        });
        if (!response.ok) return;
        const data = await response.json();
        if (data.isUpToDate === false && typeof data.currentCommitHash === 'string' &&
            /^[a-f0-9]{7,64}$/i.test(data.currentCommitHash)) return data.currentCommitHash;
    } finally {
        clearTimeout(timeout);
    }
}

async function showNotice(ctx, installed) {
    const title = installed ? '嘎嘎烧烤已更新至 ' + version : '嘎嘎烧烤有新版本';
    const message = installed ? changes.map(([heading, body]) =>
        `<p><strong>${heading}</strong><br>${body}</p>`).join('') : '在「管理扩展」中找到 Puppy ThinkLess，点击更新后刷新酒馆即可。';
    const manage = !installed && document.getElementById('extensions_details');
    const options = manage ? {okButton:'前往管理扩展',cancelButton:'知道了'} : {okButton:'知道了'};
    const kind = manage ? 'confirm' : 'text';
    let result;
    if (ctx.Popup?.show?.[kind]) {
        result = await ctx.Popup.show[kind](title, message, options);
    } else if (ctx.callGenericPopup && ctx.POPUP_TYPE) {
        result = await ctx.callGenericPopup('<h3>'+title+'</h3>'+message,ctx.POPUP_TYPE[kind.toUpperCase()],'',options);
    } else if (globalThis.toastr?.info) {
        globalThis.toastr.info(installed ? changes.map(parts => parts.join('\n')).join('\n\n') : message,title);
    } else return false;
    if (manage && result === (ctx.POPUP_RESULT?.AFFIRMATIVE ?? 1)) manage.click();
    return true;
}

export function mountUpdates(ctx, settings, toggle, returning, busy) {
    toggle.checked = settings.updateNotices !== false;
    const match = new URL(import.meta.url).pathname.match(/\/third-party\/([^/]+)\/updates\.js$/);
    let name;
    try { if (match) name = decodeURIComponent(match[1]); } catch { /* Non-standard installation. */ }
    const key = 'puppyThinkLess.updates.' + (name || 'local');
    let timer, running = false, pending;
    function schedule(delay) {
        clearTimeout(timer);
        if (toggle.checked) timer = setTimeout(run, delay);
    }
    function occupied() {
        const field = document.activeElement;
        return document.hidden || busy() || ctx.isGenerating?.() || document.querySelector('dialog[open]') ||
            (field?.matches('textarea, input, [contenteditable=true]') && (field.value || field.textContent));
    }
    async function run() {
        if (running || !toggle.checked) return;
        running = true;
        let next = day;
        try {
            const storage = ctx.accountStorage ?? localStorage;
            const state = JSON.parse(storage.getItem(key) || '{}');
            const save = () => storage.setItem(key, JSON.stringify(state));
            if (occupied()) { next = 15000; return; }
            if (state.version !== version) {
                if (returning && !(await showNotice(ctx, true))) return;
                state.version = version;
                state.checked = Date.now();
                state.notified = null;
                save();
                return;
            }
            if (!name) return;
            if (!pending) {
                const remaining = day - (Date.now() - (state.checked || 0));
                if (remaining > 0 && remaining <= day) { next = remaining; return; }
                state.checked = Date.now();
                save();
                pending = await checkVersion(ctx,name);
            }
            if (!toggle.checked || !pending || pending === state.notified) { pending = null; return; }
            if (occupied()) { next = 15000; return; }
            if (await showNotice(ctx,false)) {
                state.notified = pending;
                save();
            }
            pending = null;
        } catch { /* Update checks must never block startup or generation. */ }
        finally {
            running = false;
            schedule(next);
        }
    }
    toggle.onchange = () => {
        settings.updateNotices = toggle.checked;
        ctx.saveSettingsDebounced();
        schedule(1500);
    };
    const ready = () => schedule(1500);
    if (ctx.eventTypes.APP_READY) ctx.eventSource.on(ctx.eventTypes.APP_READY, ready);
    else ready();
}
