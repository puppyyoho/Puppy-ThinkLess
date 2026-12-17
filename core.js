// Pure request and response helpers. The host supplies its own YAML parser.
export const defaults = {
    mode: 'low', budget: 0, preserve: true, words: 1500, usage: false, monitor: true, resume: false, alias: '',
    transport: 'standard', tagMode: 'auto', tagName: 'story-record',
};

export function modelFamily(model) {
    if (typeof model !== 'string') return;
    const id = model.trim().toLowerCase();
    const match = id.match(/(?:^|[^a-z0-9])gemini[._ -]*4[._ -]*(neon|carbon)(?:$|[^a-z0-9])/);
    if (match) return match[1] === 'carbon' ? 'Carbon' : 'Neon';
    if (/^4[._ -]*carbon$/.test(id)) return 'Carbon';
}

export function matches(data, settings) {
    if (!['custom','vertexai'].includes(data?.chat_completion_source) || typeof data.model !== 'string') return false;
    const id = data.model.trim().toLowerCase();
    return Boolean(id) && (id === settings.alias.trim().toLowerCase() || !!modelFamily(id));
}

export function normalize(old = {}) {
    const s = { ...defaults, ...old };
    if (!old.revision && [32,64].includes(Number(s.budget))) s.budget = 0;
    s.revision = 13;
    s.budget = Math.max(0, Math.min(8192, Math.round(Number(s.budget) || 0)));
    s.words = Math.max(0, Math.min(20000, Math.round(Number(s.words) || 0)));
    s.tagName = /^[\p{L}][\p{L}\p{N}_.:-]{0,47}$/u.test(String(s.tagName || '')) ? s.tagName : defaults.tagName;
    // Keep custom choices made in beta.1, which did not have a mode switch.
    if (!['auto','manual'].includes(old.tagMode)) {
        s.tagMode = s.tagName === defaults.tagName ? 'auto' : 'manual';
    }
    if (!['standard','google'].includes(s.transport)) s.transport = 'standard';
    if (!['low','soft','prompt','direct','off'].includes(s.mode)) s.mode = 'low';
    return s;
}

// Only output-oriented system/developer markup is useful here. Never mine
// user turns, assistant history, hidden reasoning or tool payloads for tags.
const recognizable = /^(?:story[-_]?(?:record|analysis)|(?:plot|scene|character|narrative)[-_]?analysis|creative?[-_]?record|创作记录|剧情分析|剧情推演|情节分析|故事记录|创作分析|角色分析)$/i;
const reserved = /^(?:story|main|body|text|content|response|reply|answer|final|output|narrative|message|正文|文本|回复|故事|剧情|对话|内容|世界书|人物设定|状态栏|html|head|title|script|style|div|section|span|details|summary|p|hr|br|b|i|em|strong|ul|ol|li|h[1-6]|table|tr|td|code|pre|system|user|assistant|example|context|history|worldinfo|character|rules|instructions?|format|template|status|memory)$/i;
const description = /创作记录|创作分析|剧情分析|剧情推演|故事记录|情节分析|角色分析|创作思路|剧情构思|思维链|可见分析|写作思路|story record|plot analysis/i;

function* presetTexts(messages) {
    for (const m of Array.isArray(messages) ? messages : []) {
        if (!['system','developer'].includes(m?.role)) continue;
        if (typeof m.content === 'string') yield m.content;
        else if (Array.isArray(m.content)) {
            for (const p of m.content) if (typeof p?.text === 'string') yield p.text;
        }
    }
}

export function tagCandidates(messages) {
    const found = new Map();
    for (const text of presetTexts(messages)) {
        for (const match of text.matchAll(/<([\p{L}][\p{L}\p{N}_.:-]{0,47})(?:\s+[^<>\n]{0,160})?>/gu)) {
            const name = match[1], id = name.toLowerCase();
            if (reserved.test(id) || found.has(id) || match[0].endsWith('/>')) continue;
            const end = match.index + match[0].length;
            const before = text.slice(Math.max(0,match.index-36),match.index).split(/[<>。；\n]/).pop();
            const after = text.slice(end,end+36).split(/[<>。；\n]/)[0];
            if (/(?:不要|禁止|不得|无需|避免|不要使用|不可|do not|never)\s*(?:使用|输出|添加|生成|显示)?\s*$/i.test(before)) continue;
            if (/(?:正文|主文|最终回复|故事内容|故事正文)\s*[:：]?\s*$/.test(before) || /^\s*(?:正文|主文|故事内容)/.test(after)) continue;
            const contextual = description.test(before.split(/[，,]/).pop()) || description.test(after.split(/[，,]/)[0]);
            if (recognizable.test(id) || contextual ||
                /^(?:analysis|plan|planning|thinking|think|cot|outline|思维链|思考|构思)$/i.test(id) &&
                /(?:输出|格式|标签|写入|展示|可见|包裹|output|format|write)/i.test(before + after)) {
                found.set(id,name);
                if (found.size >= 16) return [...found.values()];
            }
        }
    }
    return [...found.values()];
}

// Only raise an existing target for an explicit minimum on the same line
// as the visible preset section. Do not import the length of the main story.
export function withPresetMinimum(s, messages) {
    if (!s.preserve || !s.words || !Array.isArray(messages)) return s;
    let words = s.words;
    const names = s.tagMode === 'auto' ? tagCandidates(messages) : [s.tagName || defaults.tagName];
    const tags = names.map(name => '<' + name.toLowerCase() + '>');
    for (const body of presetTexts(messages)) {
        for (const line of body.split(/[\n。；;]/)) {
            const text = line.toLowerCase();
            const tag = tags.find(t => text.includes(t));
            const start = tag ? text.indexOf(tag) + tag.length : text.search(description);
            if (start < 0) continue;
            const part = text.slice(start, start + 58).split(/正文|总字数|全文|全篇/)[0];
            const min = part.match(/(?:至少|不少于|不低于|最低|≥)\s*(\d{1,5})\s*(?:个)?(?:汉)?字/);
            if (min) words = Math.max(words, Number(min[1]));
        }
    }
    return words === s.words ? s : {...s,words};
}

export function instruction(s) {
    if (!['soft', 'prompt', 'direct'].includes(s.mode)) return '';
    const target = s.mode === 'direct'
        ? '直接从预设指定的第一个可见栏目开始创作。沿用角色设定、当前情节与叙事视角，省去预设之外的寒暄、准备说明和重复规划。'
        : Number(s.budget) === 0
        ? '原生内部推理的目标是 0 tokens，尽量跳过额外推理，直接按预设开始输出。'
        : '仅对模型原生的内部推理，尽量控制在 ' + s.budget + ' tokens 以内。';
    const keep = '完整保留预设指定的可见说明、摘要与正文的标签、顺序、章节和篇幅。';
    const example = s.tagMode === 'auto' ? '' : '（如 <' + (s.tagName || defaults.tagName) + '>）';
    const extend = s.words > 0
        ? '若预设要求输出可见的创作记录或剧情分析' + example + '，该段单独以至少 ' + s.words
          + ' 字为目标，预设要求更长时从其要求。按原栏目写足具体情节依据、角色动机和情节衔接，避免空泛概括或重复凑字。标签和正文不计入该段字数，不缩短正文，不新增预设未要求的栏目。'
        : '';
    return target + '此目标不限制任何可见输出。' + (s.preserve ? keep + extend
        + '保留预设指定的每一个可见栏目及其顺序，逐项写全，成对闭合标签后再进入下一段。不要以摘要取代原栏目。' : '');
}

function parseBody(text, yaml) {
    const value = text?.trim() ? yaml.parse(text) : null;
    if (value == null) return {};
    const items = Array.isArray(value) ? value : [value];
    if (items.some(x => !x || typeof x !== 'object' || Array.isArray(x))) throw Error('body');
    return Object.assign(Object.create(null), ...items);
}

function excluded(d, yaml) {
    const value = d.custom_exclude_body ? yaml.parse(d.custom_exclude_body) : null;
    return Array.isArray(value) ? value : typeof value === 'string' ? [value] : Object.keys(value ?? {});
}

function conflicts(body) {
    const keys = ['thinking','reasoning','thinkingConfig','thinking_config','generationConfig','generation_config'];
    return [body, body.extra_body, body.extra_body?.google, body.google].some(obj =>
        obj && typeof obj === 'object' && keys.some(k => Object.hasOwn(obj, k)));
}

// Classify only what ST is about to send. Never infer the upstream result.
export function routeOf(d, s, yaml) {
    if (s.mode === 'prompt') return 'prompt';
    if (d.chat_completion_source === 'vertexai') {
        return d.puppy_neon && d.puppy_neon_low && d.reasoning_effort === 'low' ? 'vertex' : 'skip';
    }
    try {
        const body = parseBody(d.custom_include_body, yaml);
        const keys = excluded(d, yaml);
        if (body.model && body.model !== d.model) return 'skip';
        if (s.transport === 'google') {
            return !keys.includes('extra_body') && !d.reasoning_effort && !body.reasoning_effort &&
                body.extra_body?.google?.thinking_config?.thinking_level === 'low' ? 'google' : 'skip';
        }
        return !keys.includes('reasoning_effort') && body.reasoning_effort === 'low' && !conflicts(body) ? 'standard' : 'skip';
    } catch { return 'skip'; }
}

export function prepare(d, s, yaml) {
    if (!matches(d, s) || !['low', 'soft', 'prompt', 'direct'].includes(s.mode)) return '';
    const patch = {};
    const notes = [];
    const low = s.mode !== 'prompt';
    const vertex = d.chat_completion_source === 'vertexai';
    const usage = s.usage && d.stream && !vertex;
    if (vertex) {
        // Keep the v1.3 marker names for servers with the original Neon patch.
        patch.puppy_neon = true;
        notes.push('Vertex AI');
        if (low) {
            patch.puppy_neon_low = true;
            patch.reasoning_effort = 'low';
            notes.push('请求 LOW · 需后端支持');
        }
    } else if (low || usage) {
        try {
            const body = parseBody(d.custom_include_body, yaml);
            if (body.model && body.model !== d.model) return '附加请求体覆盖模型，已跳过';
            const keys = excluded(d, yaml);
            let injected = false;
            if (low) {
                if (conflicts(body)) notes.push('已有思考配置，跳过注入');
                else if (s.transport === 'google') {
                    const extra = body.extra_body ?? {};
                    const google = extra.google ?? {};
                    if (keys.includes('extra_body')) notes.push('排除列表阻止了 Google 参数');
                    else if ('reasoning_effort' in body || [extra,google].some(x => typeof x !== 'object' || Array.isArray(x))) {
                        notes.push('附加参数冲突，跳过 Google 注入');
                    } else {
                        body.extra_body = {...extra, google: {...google, thinking_config: {thinking_level:'low', include_thoughts:false}}};
                        injected = true;
                        notes.push('谷歌模式 low · 不请求推理摘要');
                    }
                } else if (keys.includes('reasoning_effort')) notes.push('排除列表阻止了 low');
                else {
                    patch.reasoning_effort = body.reasoning_effort = 'low';
                    injected = true;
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
            if (injected || (usage && body.stream_options?.include_usage)) {
                patch.custom_include_body = yaml.stringify(body);
                // Only remove the competing ST field on the outbound copy after serialization succeeds.
                if (injected && s.transport === 'google') delete d.reasoning_effort;
            }
        } catch {
            return '自定义请求体解析失败，保留原请求';
        }
    }
    const hint = instruction(withPresetMinimum(s, d.messages));
    if (hint && Array.isArray(d.messages)) {
        // Clone the array and the edited message so shared prompt objects stay unchanged.
        const messages = d.messages.slice();
        const i = messages.findIndex(m => m?.role === 'system' && typeof m.content === 'string');
        if (i < 0) messages.unshift({ role: 'system', content: hint });
        else if (!messages[i].content.includes(hint)) messages[i] = { ...messages[i], content: messages[i].content + '\n\n' + hint };
        patch.messages = messages;
        notes.push(s.mode === 'direct' ? '直接创作' : '软目标 ' + s.budget);
    }
    Object.assign(d, patch);
    return notes.join(' · ') || '未修改';
}

function count(...values) {
    for (const value of values) {
        const n = typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value) : value;
        if (Number.isSafeInteger(n) && n >= 0) return n;
    }
}

function collectUsage(data, r) {
    // Counters are snapshots. A relay may send both OpenAI and Gemini metadata.
    for (const source of [data, data?.response, data?.interaction]) {
        if (!source) continue;
        const u = source.usage;
        const total = count(u?.completion_tokens, u?.output_tokens, u?.completionTokens, u?.outputTokens);
        if (total != null) r.total = total;
        for (const m of [source.usageMetadata, source.usage_metadata, u?.usageMetadata, u?.usage_metadata, u]) {
            if (!m || typeof m !== 'object') continue;
            const n = count(m.completion_tokens_details?.reasoning_tokens, m.output_tokens_details?.reasoning_tokens,
                m.completionTokensDetails?.reasoningTokens, m.outputTokensDetails?.reasoningTokens,
                m.completion_tokens_details?.thinking_tokens, m.output_tokens_details?.thinking_tokens,
                m.reasoning_tokens, m.reasoningTokens, m.thinking_tokens, m.thoughts_tokens,
                m.total_thought_tokens, m.thoughtsTokenCount, m.thoughts_token_count);
            if (n != null) r.thoughts = n;
            const candidates = count(m.candidatesTokenCount, m.candidates_token_count);
            if (candidates != null) r.candidates = candidates;
        }
    }
}

// Rough length of returned fragments only. Never infer hidden usage from time,
// total output, signatures, or the visible preset. No text leaves the browser.
function textUnits(text) {
    let units = 0;
    for (const c of text) units += c.codePointAt(0) < 128 ? 1 : 4;
    return units;
}

function measureFragment(r, text) {
    if (typeof text !== 'string' || !text || r.thoughts != null) return;
    r.fragmentUnits = (r.fragmentUnits || 0) + textUnits(text);
}

function collectFragments(r, msg, parts, elapsed) {
    const plain = [msg?.reasoning_content, msg?.reasoning, msg?.thinking].find(x => typeof x === 'string' && x);
    const details = Array.isArray(msg?.reasoning_details) ? msg.reasoning_details : [];
    const thoughts = parts.filter(p => p?.thought === true && p.text);
    if (!plain && !details.length && !thoughts.length) return;
    if (r.stream) {
        r.reasoningAt ??= elapsed;
        r.last = elapsed;
    }
    // Relays often duplicate one fragment in several fields of the same event.
    if (plain) measureFragment(r, plain);
    else if (thoughts.length) {
        for (const p of thoughts) measureFragment(r, p.text);
    } else {
        for (const detail of details) {
            if (detail?.type === 'reasoning.text') measureFragment(r, detail.text);
            if (detail?.type === 'reasoning.summary') measureFragment(r, detail.summary);
        }
    }
}

export function fragmentEstimate(r) {
    return r.thoughts == null && r.fragmentUnits > 0 ? Math.ceil(r.fragmentUnits / 4) : undefined;
}

// Only count letters and digits inside the visible preset block. Carry at
// most a short partial tag across SSE boundaries, never retain message text.
export function countPreset(r, text) {
    if (typeof text !== 'string' || !text || r.ambiguous) return;
    let tag = r.tag || '';
    const auto = r.tagMode === 'auto';
    const options = r.tagOptions || [];
    for (const c of text) {
        if (c === '<') { tag = '<'; continue; }
        if (tag) {
            if (c === '>') {
                const name = tag.trim().split(/\s+/, 1)[0].slice(1);
                const selected = auto ? (options.length ? options.find(k => k.toLowerCase() === name)
                    : recognizable.test(name) && name) : (r.tagName || defaults.tagName);
                if (r.matchedTag && name === '/' + r.matchedTag.toLowerCase() && r.chars != null) {
                    r.closed = true;
                } else if (selected && name === selected.toLowerCase() && !tag.endsWith('/')) {
                    if (r.matchedTag && name !== r.matchedTag.toLowerCase()) {
                        r.ambiguous = true;
                        r.matches = [r.matchedTag, selected];
                        delete r.chars;
                        r.closed = false;
                        tag = '';
                        break;
                    }
                    if (!r.closed) {
                        if (r.chars != null) r.malformed = true;
                        r.matchedTag = selected;
                        r.chars ??= 0;
                    }
                }
                tag = '';
                continue;
            }
            if (tag.length < 220 && c !== '\n') { tag += c.toLowerCase(); continue; }
            tag = '';
        }
        if (r.closed && c.trim()) r.afterPreset = true;
        if (!r.closed && r.chars != null && /[\p{L}\p{N}]/u.test(c)) r.chars++;
    }
    if (tag) r.tag = tag;
    else delete r.tag;
}

export function collect(data, r, elapsed) {
    collectUsage(data, r);
    const choice = data?.choices?.[0];
    const delta = choice?.delta;
    const candidate = data?.candidates?.[0];
    const parts = Array.isArray(candidate?.content?.parts) ? candidate.content.parts : [];
    collectFragments(r, delta ?? choice?.message, parts, elapsed);
    const content = delta?.content ?? choice?.message?.content ?? choice?.text ??
        parts.filter(part => !part.thought).map(part => part.text || '').join('');
    if (r.words > 0 || r.protect || r.watch) countPreset(r, content);
    if (r.outputUnits != null && typeof content === 'string' && content) r.outputUnits += textUnits(content);
    if (r.watch && typeof content === 'string' && content.length) {
        r.received = (r.received || 0) + content.length;
        if (content.trim()) r.wrote = true;
    }
    if (delta?.tool_calls || delta?.function_call || parts.some(p => p.functionCall)) r.tools = true;
    if (candidate?.finishReason && candidate.finishReason !== 'FINISH_REASON_UNSPECIFIED') {
        r.finish = ({STOP:'stop', MAX_TOKENS:'length', SAFETY:'content_filter'})[candidate.finishReason] || candidate.finishReason;
        if (!['stop','length','content_filter'].includes(r.finish)) r.error = true;
    }
    if (data?.promptFeedback?.blockReason) r.error = true;
    if (delta?.content || (r.stream && content)) {
        r.first ??= elapsed;
        r.last = elapsed;
    }
    if (choice?.finish_reason) {
        const reason = String(choice.finish_reason).toLowerCase();
        r.finish = ['max_tokens','max_output_tokens'].includes(reason) ? 'length' : reason;
        if (!['stop','length','content_filter','tool_calls','function_call','end_turn'].includes(r.finish)) r.unconfirmed = true;
    }
    if (data?.error || data?.type === 'error') r.error = true;
}

// ST may pipe SSE without forwarding the upstream Content-Type header.
// Parse a clone only. Keep counters and timestamps, never a transcript.
export async function readUsage(response, r, elapsed, stop) {
    const type = response.headers.get('content-type')?.toLowerCase() ?? '';
    // ST chooses its SSE reader by request mode. Some gateways label SSE as JSON.
    const streaming = r.stream || type.includes('event-stream');
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const cancel = () => { reader.cancel().catch(() => {}); };
    stop?.addEventListener('abort', cancel, {once:true});
    let tail = '';
    let partial = '';
    let seen = false;
    let sse = false;
    let deltaFrame = false;
    const consume = line => {
        if (!line.trim()) {
            if (sse) partial = '';
            return;
        }
        if (line.startsWith('data:')) {
            sse = true;
            line = line.slice(5).trimStart();
        } else if (sse || /^(?:event:|id:|retry:|:)/.test(line)) return;
        if (line.trim() === '[DONE]') return true;
        if (!partial && !line.trimStart().startsWith('{')) return;
        partial += line + '\n';
        if (partial.length > 2000000) throw Error('Oversized event');
        if (!line.trimEnd().endsWith('}')) return;
        let data;
        try { data = JSON.parse(partial); } catch { return; }
        partial = '';
        if (data?.choices?.[0]?.delta) deltaFrame = true;
        collect(data, r, elapsed());
        seen = true;
    };
    try {
        while (!stop?.aborted) {
            const {done, value} = await reader.read();
            if (stop?.aborted) return;
            if (value?.byteLength && r.headersAt != null) r.packetAt ??= elapsed();
            tail += decoder.decode(value, {stream:!done});
            if (!streaming) {
                if (!done) continue;
                collect(JSON.parse(tail), r, elapsed());
                return;
            }
            // A CRLF can straddle two chunks. Keep a trailing CR for the next read.
            const cr = !done && tail.endsWith('\r');
            const lines = (cr ? tail.slice(0,-1) : tail).split(/\r\n|\r|\n/);
            tail = done ? '' : lines.pop();
            if (cr) tail += '\r';
            if (tail.length > 2000000) throw Error('Oversized event');
            for (const line of lines) if (consume(line)) return;
            if (done) {
                if (!seen) throw Error('Missing response');
                if ((sse || deltaFrame) && !r.finish && !r.error && r.thoughts == null && r.total == null) r.unconfirmed = true;
                break;
            }
        }
    } finally {
        stop?.removeEventListener('abort', cancel);
        cancel();
    }
}

export function phase(r, done) {
    if (r.resumeState) return r.resumeState;
    if (r.failure) return r.failure;
    if (r.error) return '接口报错';
    if (r.finish === 'length') return '达到输出上限';
    if (r.finish === 'content_filter') return '内容被过滤';
    if (r.statsLost && done) return r.localDone ? '酒馆已输出 · 统计不完整' : '统计读取中断';
    if (r.unconfirmed) return '流结束，未收到完成标记';
    if (done) return '已完成';
    if (r.finish) return '等待流结束';
    if (r.first != null || r.localAt != null) return '正在输出正文';
    if (r.reasoningAt != null) return '收到推理片段';
    return r.stream ? '等待正文首字' : '等待完整回复';
}

function shortTime(seconds, precise = false) {
    if (seconds == null) return '—';
    if (seconds >= 1000) return Math.floor(seconds / 60) + 'm';
    if (!precise && seconds > 0 && seconds < 1) return '<1s';
    return (precise && seconds < 100 ? seconds.toFixed(1) : Math.round(seconds)) + 's';
}

function shortTokens(exact, estimate) {
    const n = exact ?? estimate;
    if (n == null) return '—';
    const value = n >= 999500 ? +(n / 1000000).toFixed(1) + 'm'
        : n >= 100000 ? Math.round(n / 1000) + 'k'
        : n >= 1000 ? +(n / 1000).toFixed(1) + 'k' : String(n);
    return (exact == null ? '≈' : '') + value + ' T';
}

export function liveStats(r, now, done) {
    const local = r.first == null && r.localAt != null;
    const writing = r.first != null || local;
    const thinking = !writing && r.reasoningAt != null;
    const gap = now - (r.last ?? now);
    const first = shortTime(r.first ?? r.localAt);
    const output = shortTokens(done ? r.total ?? r.candidates : undefined,
        r.outputUnits > 0 ? Math.ceil(r.outputUnits / 4) : undefined);
    const reason = shortTokens(r.thoughts, fragmentEstimate(r));
    let label = writing ? '输出中' : thinking ? '思考中' : '等待中';
    let tone = writing ? 'writing' : thinking ? 'thinking' : 'waiting';
    let key = thinking ? '推理' : local ? '酒馆出字' : writing ? '首字 ' + first : '首字';
    let detail = thinking ? reason : writing ? output : '—';
    if (local) detail = '≈' + first;
    if (r.resumeState) {
        label = r.resumeState.includes('准备') ? '待续写' : r.resumeState.includes('尝试') ? '尝试续写' : '未续写';
        tone = 'paused';
    } else if (done || r.error || r.failure || r.finish) {
        const issue = r.failure === '已停止' ? '已停止' : r.failure || r.error ? '出错了'
            : r.finish === 'length' ? '到上限' : r.finish === 'content_filter' ? '已过滤'
            : r.statsLost ? '统计缺失' : r.unconfirmed ? '流中断' : null;
        label = issue ?? (done ? '已完成' : '收尾中');
        tone = issue ? 'paused' : done ? 'complete' : 'writing';
        if (!writing && output !== '—') {
            key = '输出';
            detail = output;
        }
    } else if (r.stream && writing && !local && !r.statsLost && gap >= 10 && !r.tools) {
        label = '已停顿';
        tone = 'paused';
        key = '输出';
        detail = output;
        now = gap;
    }
    return {label, time: shortTime(now, true), key, detail, tone};
}

export function compare(r, done) {
    if (r.thoughts == null) {
        if (fragmentEstimate(r) != null) return '仅估算回传片段';
        if (!done) return '等待用量回传';
        if (r.statsLost) return '未读取到思考用量';
        if (r.failure || r.error) return '统计不可用';
        if (r.total != null || r.candidates != null) return '未返回思考分项';
        return r.stream && !r.vertex && !r.requested ? '未返回，可开启下方流式用量' : '接口未返回思考用量';
    }
    if (!done) return '接口已回传用量';
    if (r.resumeState || r.failure || r.error || r.statsLost || r.unconfirmed || r.finish === 'length' || r.finish === 'content_filter') return '仅为已回传用量';
    if (r.target == null) return '未设软目标';
    const difference = r.thoughts - r.target;
    if (difference === 0) return '恰好达到目标';
    return difference > 0 ? '超出 ' + difference + ' tokens' : '低于目标 ' + (-difference) + ' tokens';
}
