// Rebuilding a message may change its key order. Array order and all values
// must still match the serialized request, including tools and media blocks.
function orderedKeys(key, value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
    return Object.fromEntries(Object.keys(value).sort().map(name => [name,value[name]]));
}

function sameConnection(cfg, data, readOnly) {
    const source = data.chat_completion_source;
    if (!source || cfg?.chat_completion_source !== source) return false;
    const model = cfg[source + '_model'];
    if (!model && !readOnly) return false;
    if (model && model !== data.model) return false;
    if (source === 'custom') {
        // Some read-only TT events omit the relay URL.
        if ((!readOnly || data.custom_url) && cfg.custom_url !== data.custom_url) return false;
        if (cfg.custom_api_format && cfg.custom_api_format !== data.custom_api_format) return false;
    }
    if (source === 'openai' && (cfg.reverse_proxy || '') !== (data.reverse_proxy || '')) return false;
    return true;
}

// A message event can recover a missed dispatch, but cannot prove anything
// about HTTP headers or hidden reasoning. Discard the ticket on real capture.
export function foregroundReplies(on, context, types, monitoring, finish) {
    let turn;
    const clear = () => { turn = undefined; };
    on('CHAT_CHANGED', clear);
    on('GENERATION_STOPPED', clear);
    on('GENERATION_STARTED', (type, options, dryRun) => {
        if (dryRun || !types.has(type)) return;
        clear();
        const ctx = context();
        if (ctx.mainApi !== 'openai' || options?.agentResume || options?.jsonSchema) return;
        turn = {type, chat:ctx.chatId, monitor:monitoring(), start:performance.now(),
            prefix:type === 'continue' ? ctx.chat?.at(-1)?.mes?.length || 0 : 0};
    });
    on('GENERATION_ENDED', () => {
        // Stop matching requests immediately. TT may still deliver MESSAGE_RECEIVED.
        if (!turn) return;
        turn.prompt = undefined;
        const ended = turn;
        setTimeout(() => { if (turn === ended) clear(); }, 1000);
    });
    on('STREAM_TOKEN_RECEIVED', text => {
        if (!turn || turn.first != null || !text?.trim?.()) return;
        const proc = context().streamingProcessor;
        if (proc?.type === turn.type && proc.result === text) turn.first = (performance.now()-turn.start)/1000;
    });
    on('MESSAGE_RECEIVED', (index, type) => {
        if (!turn?.monitor) return;
        // TT saves non-streaming continuations as appendFinal and can
        // normalize a regenerated reply to normal when creating a new row.
        if (type !== turn.type && !(turn.type === 'continue' && type === 'appendFinal') &&
            !(turn.type === 'regenerate' && type === 'normal')) return;
        const ctx = context();
        const msg = ctx.chat?.[index];
        if (ctx.mainApi !== 'openai' || ctx.chatId !== turn.chat || !msg || index !== ctx.chat.length - 1 || msg.is_user || msg.is_system ||
            msg.extra?.tauritavern?.agent?.runId || typeof msg.mes !== 'string') return;
        const proc = ctx.streamingProcessor;
        if (proc && (proc.isStopped || proc.abortController?.signal.aborted ||
            proc.type !== turn.type || proc.messageId !== index)) return;
        const text = proc?.result || msg.mes.slice(turn.prefix);
        if (!text.trim() || ['...', '…'].includes(text.trim())) return;
        const ticket = turn;
        clear();
        const cfg = ctx.chatCompletionSettings;
        finish({type:ticket.type, stream:!!proc, messages:[], model:msg.extra?.model, chat_completion_source:msg.extra?.api ?? cfg?.chat_completion_source},
            {text, localAt:ticket.first, duration:(performance.now()-ticket.start)/1000});
    });
    return {
        clear,
        remember(getPrompt, type) {
            if (turn && type === turn.type) {
                turn.start = performance.now();
                // Later handlers may replace the prompt array on this same event.
                turn.prompt = getPrompt;
            }
        },
        claimed() {
            if (turn) turn.prompt = undefined;
        },
        // Only a full copy of this foreground prompt can qualify. The POST
        // still has to match, including the processor's AbortSignal for SSE.
        copied(data, readOnly = false) {
            if (!turn?.prompt || turn.type !== data?.type || data.json_schema || !data.messages?.length) return false;
            const ctx = context();
            if (turn.chat !== ctx.chatId || ctx.mainApi !== 'openai' ||
                !sameConnection(ctx.chatCompletionSettings,data,readOnly)) return false;
            const proc = ctx.streamingProcessor;
            if (data.stream) {
                const signal = proc?.abortController?.signal;
                if (!signal || signal.aborted || proc.isStopped || (proc.type && proc.type !== turn.type)) return false;
            } else if (proc && !proc.isFinished) return false;
            try {
                // Mirror ST's filter. Compare every message, including roles and tool metadata.
                const prompt = turn.prompt()?.filter(msg => msg && typeof msg === 'object');
                return Array.isArray(data.messages) && prompt?.length === data.messages.length &&
                    prompt.every((msg,i) => msg === data.messages[i] ||
                        JSON.stringify(msg,orderedKeys) === JSON.stringify(data.messages[i],orderedKeys));
            } catch { return false; }
        },
    };
}
