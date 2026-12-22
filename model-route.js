// Compare only public Gemini families. Relay prefixes, dates and private
// aliases must not enter history or copied diagnostics.
const names = {
    carbon:'Carbon', neon:'Neon', hydrogen:'Hydrogen', helium:'Helium', argon:'Argon',
    flash:'Flash', flashlite:'Flash Lite', pro:'Pro',
};
const safeLabel = value => typeof value === 'string' &&
    /^(?:Carbon|Neon|Hydrogen|Helium|Argon|(?:\d(?:\.\d)? )?(?:Flash(?: Lite)?|Pro))$/.test(value)
    ? value : undefined;

function family(value) {
    if (typeof value !== 'string' || value.length > 512) return;
    const raw = value.trim().toLowerCase();
    // Prefer an explicit model over channel names such as carbon-proxy.
    const id = raw.slice(Math.max(0, raw.lastIndexOf('gemini')));
    const named = id.match(/(?:^|[^a-z0-9])(?:gemini[ ._-]*)?(?:4[ ._-]*)?(neon|carbon|hydrogen|helium|argon)(?=$|[^a-z0-9])/);
    if (named) return names[named[1]];
    const tier = id.match(/^(?:gemini[ ._-]*)?(\d(?:\.\d)?)[ _-]+(flash[ _-]*lite|flash|pro)(?=$|[^a-z0-9])/);
    if (tier) return tier[1] + ' ' + names[tier[2].replace(/[ _-]/g,'')];
    if (/^(?:gemini-)?flash[-_ ]?lite$/.test(id)) return names.flashlite;
    if (/^(?:gemini-)?flash$/.test(id)) return names.flash;
}

export function startRoute(model) {
    return { requested:family(model) };
}

// Called for every JSON event, including STOP and usage-only trailers.
// Prefer the native modelVersion over a gateway's echoed model field.
export function readRoute(route, data) {
    if (!route || !data) return;
    const sources = [data, data.response, data.interaction];
    let version, model, hasVersion = false, hasModel = false;
    for (const source of sources) {
        const raw = source?.modelVersion ?? source?.model_version;
        if (typeof raw === 'string' && raw.trim()) hasVersion = true;
        if (typeof source?.model === 'string' && source.model.trim()) hasModel = true;
        version ??= family(raw);
        model ??= family(source?.model);
    }
    // Empty usage trailers say nothing about routing. An unrecognized
    // version, however, must not be masked by a familiar model echo.
    if (!hasVersion && !hasModel) return;
    const label = hasVersion ? version : model;
    if (!label) {
        route.unrecognized = true;
        return;
    }
    const field = version ? 'version' : 'model';
    route.source = !route.source || route.source === field ? field : 'mixed';
    route.first ??= label;
    if (label !== route.first) route.change ??= label;
    route.last = label;
}

export function routeSnapshot(route) {
    if (!route) return;
    return {
        requested:safeLabel(route.requested),
        unrecognized:route.unrecognized === true,
        source:['version','model','mixed'].includes(route.source) ? route.source : undefined,
        first:safeLabel(route.first), change:safeLabel(route.change), last:safeLabel(route.last),
    };
}

// Legacy records have no routing observation. A matching label cannot
// certify the upstream model, especially through an OpenAI-compatible relay.
export function routeSummary(row) {
    const route = row?.modelRoute;
    if (!route) return;
    const requested = safeLabel(route.requested);
    const first = safeLabel(route.first);
    const last = safeLabel(route.last);
    const change = safeLabel(route.change);
    const source = route.source === 'version' ? 'modelVersion' : route.source === 'mixed' ? 'model / modelVersion' : 'model';
    const trail = change ? [first, change, ...(last === change ? [] : [last])].join(' → ') : last;
    const detail = '请求 ' + (requested || '未知') + ' · ' + source + ' 回报 ' + trail;
    if (change) return { warning:true, title:'返回标识变化', detail };
    if (requested && last && requested !== last) return { warning:true, title:'模型标识不符', detail };
    if (!last) return { title:'路由待确认', detail:'未获得可识别的模型标识' };
    if (!requested) return { title:'路由待确认', detail:source + ' 回报 ' + last + '，请求别名无法核对' };
    if (route.unrecognized) return { title:'路由待确认', detail:'部分模型标识无法识别' };
    if (row.status !== '已完成') return { title:'路由待确认', detail:source + ' 已回报 ' + last };
    return { title:'系列标识一致', detail:source + ' 回报 ' + last };
}

export function routeText(row) {
    const result = routeSummary(row);
    return result && result.title + ' · ' + result.detail;
}
