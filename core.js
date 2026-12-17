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

function count(...values) {
    return values.find(n => Number.isSafeInteger(n) && n >= 0);
}

export function collect(data, r, elapsed) {
    const u = data?.usage ?? data?.response?.usage ?? data?.interaction?.usage;
    const n = count(u?.completion_tokens_details?.reasoning_tokens, u?.output_tokens_details?.reasoning_tokens,
        u?.reasoning_tokens, u?.total_thought_tokens, data?.usageMetadata?.thoughtsTokenCount,
        data?.usage_metadata?.thoughts_token_count, u?.thoughtsTokenCount, u?.thoughts_token_count);
    // Streaming usage is a snapshot. Never add repeated counters together.
    if (n != null) r.thoughts = n;
    const total = count(u?.completion_tokens, u?.output_tokens);
    if (total != null) r.total = total;
    const choice = data?.choices?.[0];
    const delta = choice?.delta;
    if (delta?.reasoning_content || delta?.reasoning || delta?.reasoning_details?.length) {
        r.reasoningAt ??= elapsed;
        r.last = elapsed;
    }
    if (delta?.content || (r.stream && (choice?.message?.content || choice?.text))) {
        r.first ??= elapsed;
        r.last = elapsed;
    }
    if (choice?.finish_reason) r.finish = choice.finish_reason;
    if (data?.error || data?.type === 'error') r.error = true;
}

// ST may pipe SSE without forwarding the upstream Content-Type header.
// Parse a clone only. Keep counters and timestamps, never a transcript.
export async function readUsage(response, r, elapsed) {
    const type = response.headers.get('content-type')?.toLowerCase() ?? '';
    if (!type.includes('event-stream') && (!r.stream || type.includes('application/json'))) {
        collect(await response.json(), r, elapsed());
        return;
    }
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let tail = '';
    let seen = false;
    try {
        while (true) {
            const {done, value} = await reader.read();
            const lines = (tail + (value || '')).split(/\r?\n/);
            tail = done ? '' : lines.pop();
            if (tail.length > 2000000) throw Error('Oversized event');
            for (const line of lines) {
                const payload = line.startsWith('data:') ? line.slice(5).trim() : line.trim();
                if (payload === '[DONE]') return;
                if (!payload.startsWith('{')) continue;
                try {
                    collect(JSON.parse(payload), r, elapsed());
                    seen = true;
                } catch { /* ignore non-JSON heartbeats */ }
            }
            if (done) {
                if (!seen) throw Error('Missing response');
                if (!r.finish && !r.error && r.thoughts == null && r.total == null) r.unconfirmed = true;
                break;
            }
        }
    } finally {
        reader.cancel().catch(() => {});
    }
}

export function phase(r, done) {
    if (r.failure) return r.failure;
    if (r.error) return '接口报错';
    if (r.finish === 'length') return '达到输出上限';
    if (r.finish === 'content_filter') return '内容被过滤';
    if (r.unconfirmed) return '流结束，未收到完成标记';
    if (done) return '已完成';
    if (r.finish) return '等待流结束';
    if (r.first != null) return '正在输出正文';
    if (r.reasoningAt != null) return '收到推理片段';
    return r.stream ? '等待正文首字' : '等待完整回复';
}

export function compare(r, done) {
    if (r.thoughts == null) {
        if (!done) return '等待用量回传';
        if (r.failure || r.error) return '统计不可用';
        return r.stream && !r.requested ? '未返回，可开启下方流式用量' : '接口未返回思考用量';
    }
    if (!done) return '接口已回传用量';
    if (r.failure || r.error || r.unconfirmed || r.finish === 'length' || r.finish === 'content_filter') return '仅为已回传用量';
    if (!r.target) return '未设软目标';
    const difference = r.thoughts - r.target;
    if (difference === 0) return '恰好达到目标';
    return difference > 0 ? '超出 ' + difference + ' tokens' : '低于目标 ' + (-difference) + ' tokens';
}
