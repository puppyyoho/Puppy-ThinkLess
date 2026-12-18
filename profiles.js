import { normalize } from './core.js?v=2.6.0-beta.1';

// Auto-continue, monitoring and custom model matching are always global.
const fields = ['mode','transport','budget','preserve','words','protection','tagMode','tagName','usage'];
const pick = settings => Object.fromEntries(fields.map(k => [k, settings[k]]));

// Stable local lookup key. Never use the raw URL, query, credentials or preset as a storage key.
export function fingerprint(text) {
    let a = 0x811c9dc5, b = 0x9e3779b9;
    for (const c of text) {
        a = Math.imul(a ^ c.codePointAt(0), 16777619);
        b = Math.imul(b ^ c.codePointAt(0), 0x5bd1e995);
    }
    return 'p' + (a >>> 0).toString(36) + '-' + (b >>> 0).toString(36);
}

export function profileFor(ctx,request) {
    const p = connectionFor(ctx,request);
    return p?.id ? p : undefined;
}

export function connectionFor(ctx, request) {
    const cfg = ctx.chatCompletionSettings ?? {};
    const source = request?.chat_completion_source ?? cfg.chat_completion_source;
    const preset = cfg.preset_settings_openai;
    if (!['custom','vertexai'].includes(source)) return;
    const vertex = source === 'vertexai';
    const model = (request?.model ?? (vertex ? cfg.vertexai_model : cfg.custom_model) ?? ctx.getChatCompletionModel?.() ?? '').trim();
    if (!model) return;
    let channel = '';
    if (vertex) channel = request?.vertexai_region ?? cfg.vertexai_region ?? '';
    else {
        const address = request?.custom_url ?? cfg.custom_url;
        if (address) {
            try {
                const url = new URL(address);
                channel = url.origin + url.pathname.replace(/\/+$/, '');
            } catch { return; }
        }
    }
    const channelId = fingerprint(JSON.stringify([source,channel]));
    if (!preset) return {channelId,vertex};
    return {channelId,id:fingerprint(JSON.stringify([preset,source,model,channel])),preset,model,vertex};
}

export function createMemory(base) {
    const profiles = base.profiles ??= {};
    const view = normalize(base);
    let current;
    function resolve(profile) {
        const saved = base.independent && profile && profiles[profile.id];
        return saved ? normalize({...base,...pick(saved), usage:base.monitor && saved.usage}) : base;
    }
    function select(profile) {
        current = profile;
        Object.assign(view, resolve(profile));
    }
    function save() {
        for (const field of ['monitor','resume','alias']) base[field] = view[field];
        if (base.independent && current) profiles[current.id] = pick(view);
        else Object.assign(base, pick(view));
        if (!base.monitor) {
            base.usage = false;
            for (const item of Object.values(profiles)) item.usage = false;
        }
    }
    return {
        view, select, save, resolve,
        get current() { return current; },
        get saved() { return !!profiles[current?.id]; },
        toggle(enabled) { base.independent = enabled; select(current); },
        forget() { if (current) delete profiles[current.id]; select(current); },
    };
}
