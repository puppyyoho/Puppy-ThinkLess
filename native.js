// Detect the new per-source settings, not just the old Custom-only button.
// No version probe or server-side change is needed.
const mapping = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export function backendMode(settings, doc, tauri = false) {
    if (tauri) return 'tauri';
    const version = doc.getElementById('version_display')?.textContent?.match(/\b(\d+)\.(\d+)\.\d+/);
    const modern = version && (+version[1] > 1 || (+version[1] === 1 && +version[2] >= 20));
    if (version && !modern) return 'legacy';
    const config = mapping(settings?.additional_parameters);
    const control = !!doc.querySelector('#customize_additional_parameters .additional_parameters_count');
    if ((modern && (config || control)) || (config && control)) return 'native';
    return modern ? 'unknown' : 'legacy';
}

// 1.20 merges each YAML mapping deeply and applies dotted exclusions last.
// Keep list entries in order so nested user fields survive serialization.
function fields(d, yaml, tauri) {
    const custom = d.chat_completion_source === 'custom';
    // TT serializes per-source overrides into custom_* even for OpenAI and Vertex.
    const flat = custom || tauri;
    const params = d.additional_parameters ?? {};
    if (!flat && !mapping(params)) throw Error('parameters');
    const parse = raw => tauri && typeof raw === 'object' ? raw : raw?.trim() ? yaml.parse(raw) : null;
    const value = parse(flat ? d.custom_include_body : params.include_body);
    let items = value == null ? [] : Array.isArray(value) ? value : [value];
    if (tauri) items = items.filter(item => item !== null);
    if (!items.every(mapping)) throw Error('include_body');
    // TT processes a list as last value wins for each top-level key.
    if (tauri && items.length > 1) items = [Object.fromEntries(items.flatMap(Object.entries))];
    const removed = parse(flat ? d.custom_exclude_body : params.exclude_body);
    let keys = removed == null ? [] : Array.isArray(removed) ? removed
        : mapping(removed) ? Object.keys(removed) : [removed];
    if (tauri) keys = keys.filter(key => key !== null);
    if (!keys.every(key => typeof key === 'string')) throw Error('exclude_body');
    if (tauri) keys = keys.map(key => key.trim());
    const blocked = path => keys.some(key => key === path || path.startsWith(key + '.'));
    return { custom, items, blocked };
}

export function nativeTargetMatches(d, yaml, tauri = false) {
    try {
        const { items, blocked } = fields(d, yaml, tauri);
        return !blocked('model') && !blocked('messages') && !blocked('contents') &&
            items.every(item => (!Object.hasOwn(item,'model') || item.model === d.model) &&
                !Object.hasOwn(item,'messages') && !Object.hasOwn(item,'contents'));
    } catch { return false; }
}

const controls = ['thinking','reasoning','thinkingConfig','thinking_config','generationConfig','generation_config'];
function conflict(item, google, effort, checking) {
    const extra = item.extra_body;
    for (const part of [item, extra, extra?.google, item.google]) {
        if (part === undefined) continue;
        if (!mapping(part)) return true;
        if ('reasoning_effort' in part && (part !== item || google || part.reasoning_effort !== effort)) return true;
        for (const key of controls) {
            if (!Object.hasOwn(part,key)) continue;
            if (checking && google && part === extra?.google && key === 'thinking_config' &&
                part[key]?.thinking_level === effort && Object.keys(part[key]).every(k => ['thinking_level','include_thoughts'].includes(k))) continue;
            return true;
        }
    }
    return false;
}

export function nativeRoute(d, s, yaml, effort, patch) {
    const { items, blocked, custom } = fields(d, yaml, s.tauriForward);
    if (!effort && !custom) return 'prompt';
    if (d.chat_completion_source === 'vertexai') {
        if (blocked('generationConfig.thinkingConfig.thinkingLevel') ||
            (s.tauriForward && items.some(item => 'reasoning_effort' in item || 'generationConfig' in item)) ||
            items.some(item => 'thinkingConfig' in item || ('generationConfig' in item &&
                (!mapping(item.generationConfig) || 'thinkingConfig' in item.generationConfig)))) return 'skip';
        const level = effort === 'minimal' ? 'min' : effort;
        if (patch) patch.reasoning_effort = level;
        return (patch || d.reasoning_effort === level) ? 'vertex' : 'skip';
    }
    const google = (custom ? s.transport : s.openaiTransport) === 'google';
    const route = google ? 'google' : custom ? 'standard' : 'openai';
    if (effort && (blocked(google ? 'extra_body.google.thinking_config.thinking_level' : 'reasoning_effort') ||
        items.some(item => conflict(item, google, effort, !patch)))) return 'skip';
    if (!patch) {
        const present = items.some(item => google ? item.extra_body?.google?.thinking_config?.thinking_level === effort
            : item.reasoning_effort === effort);
        return present && (google ? !d.reasoning_effort : d.reasoning_effort === effort) ? route : 'skip';
    }
    const addition = {};
    if (effort && google) {
        const config = {thinking_level:effort};
        if (custom && s.mode !== 'params' && !blocked('extra_body.google.thinking_config.include_thoughts')) config.include_thoughts = false;
        addition.extra_body = {google:{thinking_config:config}};
    } else if (effort) {
        addition.reasoning_effort = effort;
    }
    if (custom && s.usage && d.stream && !blocked('stream_options.include_usage') &&
        items.every(item => !('stream_options' in item) || (mapping(item.stream_options) && !('include_usage' in item.stream_options)))) {
        addition.stream_options = {include_usage:true};
    }
    if (!Object.keys(addition).length) return 'prompt';
    if (s.tauriForward) {
        // TT replaces entire objects, so keep the user's sibling fields explicitly.
        const base = items[0] ?? {};
        if (addition.extra_body) {
            const extra = base.extra_body;
            addition.extra_body = {...extra,google:{...extra?.google,...addition.extra_body.google}};
        }
        if (addition.stream_options) addition.stream_options = {...base.stream_options,...addition.stream_options};
        patch.custom_include_body = yaml.stringify({...base,...addition});
    } else {
        const text = yaml.stringify(items.length ? [...items,addition] : addition);
        if (custom) patch.custom_include_body = text;
        else patch.additional_parameters = {...d.additional_parameters,include_body:text};
    }
    if (!effort) return 'prompt';
    if (google) delete d.reasoning_effort;
    else patch.reasoning_effort = effort;
    return route;
}
