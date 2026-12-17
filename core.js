// Pure request and response helpers. The host supplies its own YAML parser.
export const defaults = {
    mode: 'low', budget: 64, preserve: true, usage: false, monitor: true, alias: '',
};

export function matches(data, settings) {
    if (data?.chat_completion_source !== 'custom' || typeof data.model !== 'string') return false;
    const id = data.model.trim().toLowerCase();
    return Boolean(id) && (id === settings.alias.trim().toLowerCase()
        || /(?:^|[^a-z0-9])gemini[._ -]*4[._ -]*neon(?:$|[^a-z0-9])/.test(id));
}

export function instruction(s) {
    if (!['soft', 'prompt'].includes(s.mode)) return '';
    const n = Math.max(1, Math.min(8192, Math.round(Number(s.budget) || 64)));
    return '仅对模型原生、不可见的内部推理，尽量控制在 ' + n + ' tokens 以内。此目标不限制任何可见输出。'
        + (s.preserve ? '请完整保留预设要求的可见说明、推理摘要和正文，遵循原有标签、顺序、分段与篇幅要求，不要因该目标省略或缩短任何可见段落。' : '');
}

function parseBody(text, yaml) {
    const value = text?.trim() ? yaml.parse(text) : null;
    if (value == null) return {};
    const items = Array.isArray(value) ? value : [value];
    if (items.some(x => !x || typeof x !== 'object' || Array.isArray(x))) throw Error('body');
    return Object.assign(Object.create(null), ...items);
}

export function prepare(d, s, yaml) {
    if (!matches(d, s) || !['low', 'soft', 'prompt'].includes(s.mode)) return '';
    const patch = {};
    const notes = [];
    const low = s.mode !== 'prompt';
    const usage = s.usage && d.stream;
    if (low || usage) {
        try {
            const body = parseBody(d.custom_include_body, yaml);
            if (body.model && body.model !== d.model) return '附加请求体覆盖模型，已跳过';
            const exclude = d.custom_exclude_body ? yaml.parse(d.custom_exclude_body) : null;
            const keys = Array.isArray(exclude) ? exclude : typeof exclude === 'string' ? [exclude] : Object.keys(exclude ?? {});
            if (low) {
                if (keys.includes('reasoning_effort')) notes.push('排除列表阻止了 low');
                else if (['thinking','reasoning','thinkingConfig','thinking_config','generationConfig','generation_config'].some(k => k in body)) {
                    notes.push('已有思考配置，跳过 low');
                } else {
                    patch.reasoning_effort = body.reasoning_effort = 'low';
                    notes.push('已设置 low');
                }
            }
            if (usage && !keys.includes('stream_options')) {
                const so = body.stream_options ?? {};
                if (typeof so === 'object' && !Array.isArray(so)) {
                    body.stream_options = { ...so, include_usage: true };
                    notes.push('已请求用量');
                }
            }
            if (patch.reasoning_effort || (usage && body.stream_options?.include_usage)) {
                patch.custom_include_body = yaml.stringify(body);
            }
        } catch {
            return '自定义请求体解析失败，保留原请求';
        }
    }
    const hint = instruction(s);
    if (hint && Array.isArray(d.messages)) {
        // Clone the array and the edited message so shared prompt objects stay unchanged.
        const messages = d.messages.slice();
        const i = messages.findIndex(m => m?.role === 'system' && typeof m.content === 'string');
        if (i < 0) messages.unshift({ role: 'system', content: hint });
        else if (!messages[i].content.includes(hint)) messages[i] = { ...messages[i], content: messages[i].content + '\n\n' + hint };
        patch.messages = messages;
        notes.push('软目标 ' + s.budget);
    }
    Object.assign(d, patch);
    return notes.join(' · ') || '未修改';
}

export function collect(data, result, elapsed) {
    const u = data?.usage;
    const n = u?.completion_tokens_details?.reasoning_tokens ?? u?.output_tokens_details?.reasoning_tokens
        ?? u?.reasoning_tokens ?? u?.total_thought_tokens ?? data?.usageMetadata?.thoughtsTokenCount;
    if (Number.isSafeInteger(n) && n >= 0) result.thoughts = n;
    const total = u?.completion_tokens ?? u?.output_tokens;
    if (Number.isSafeInteger(total) && total >= 0) result.total = total;
    const choice = data?.choices?.[0];
    if (choice?.delta?.content && result.first == null) result.first = elapsed;
    if (choice?.finish_reason === 'length') result.cut = true;
    if (data?.error) result.error = true;
}

// Consume only the cloned response. Do not accumulate or persist chat text.
export async function readUsage(response, result, elapsed) {
    if (!response.headers.get('content-type')?.includes('text/event-stream')) {
        collect(await response.json(), result, elapsed());
        return;
    }
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let tail = '';
    try {
        while (true) {
            const {done, value} = await reader.read();
            const lines = (tail + (value || '')).split(/\r?\n/);
            tail = done ? '' : lines.pop();
            if (tail.length > 2000000) break;
            for (const line of lines) {
                if (!line.startsWith('data:')) continue;
                const payload = line.slice(5).trim();
                if (payload === '[DONE]') return;
                try { collect(JSON.parse(payload), result, elapsed()); } catch { /* non-JSON keepalive */ }
            }
            if (done) break;
        }
    } finally {
        reader.cancel().catch(() => {});
    }
}
