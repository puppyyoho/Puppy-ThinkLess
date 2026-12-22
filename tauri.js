// TauriTavern uses the ST events for foreground chat, including for providers
// which do not accept OpenAI controls. Never inject into those requests.
export function tauriObserveOnly(data) {
    const source = data?.chat_completion_source;
    return !!source && (!['custom','openai','vertexai','openrouter'].includes(source) ||
        (source === 'custom' && !!data.custom_api_format && data.custom_api_format !== 'openai_compat'));
}

// A message event can recover a missed dispatch, but cannot prove anything
// about HTTP headers or hidden reasoning. Discard the ticket on real capture.
export function tauriReplies(on, context, types, monitoring, finish) {
    let turn;
    const clear = () => { turn = undefined; };
    on('CHAT_CHANGED', clear);
    on('GENERATION_STOPPED', clear);
    on('GENERATION_STARTED', (type, options, dryRun) => {
        if (dryRun || !types.has(type)) return;
        clear();
        const ctx = context();
        if (!monitoring() || ctx.mainApi !== 'openai' || options?.agentResume || options?.jsonSchema) return;
        turn = {type, chat:ctx.chatId, start:performance.now(),
            prefix:type === 'continue' ? ctx.chat?.at(-1)?.mes?.length || 0 : 0};
    });
    on('GENERATION_ENDED', () => {
        // TT can unlock the UI just before MESSAGE_RECEIVED.
        const ended = turn;
        setTimeout(() => { if (turn === ended) clear(); }, 1000);
    });
    on('STREAM_TOKEN_RECEIVED', text => {
        if (!turn || turn.first != null || !text?.trim?.()) return;
        const proc = context().streamingProcessor;
        if (proc?.type === turn.type && proc.result === text) turn.first = (performance.now()-turn.start)/1000;
    });
    on('MESSAGE_RECEIVED', (index, type) => {
        if (!turn) return;
        // TT saves non-streaming continuations as appendFinal and can
        // normalize a regenerated reply to normal when creating a new row.
        if (type !== turn.type && !(turn.type === 'continue' && type === 'appendFinal') &&
            !(turn.type === 'regenerate' && type === 'normal')) return;
        const ctx = context();
        const msg = ctx.chat?.[index];
        if (ctx.chatId !== turn.chat || !msg || index !== ctx.chat.length - 1 || msg.is_user || msg.is_system ||
            msg.extra?.tauritavern?.agent?.runId || typeof msg.mes !== 'string') return;
        const ticket = turn;
        clear();
        const proc = ctx.streamingProcessor;
        if (proc && (proc.isStopped || proc.abortController?.signal.aborted ||
            proc.type !== ticket.type || proc.messageId !== index)) return;
        const text = proc?.result || msg.mes.slice(ticket.prefix);
        if (!text.trim() || ['...', '…'].includes(text.trim())) return;
        const cfg = ctx.chatCompletionSettings;
        finish({type:ticket.type, stream:!!proc, messages:[], model:msg.extra?.model, chat_completion_source:msg.extra?.api ?? cfg?.chat_completion_source},
            {text, localAt:ticket.first, duration:(performance.now()-ticket.start)/1000});
    });
    return {
        clear,
        remember(prompt, type) {
            if (turn && type === turn.type) {
                turn.start = performance.now();
                if (typeof WeakRef === 'function') turn.prompt = new WeakRef(prompt);
            }
        },
        // Only a full copy of this foreground prompt can qualify. The POST
        // still has to match, including the processor's AbortSignal for SSE.
        copied(data) {
            if (!turn || turn.type !== data?.type || turn.chat !== context().chatId || data.json_schema) return false;
            const prompt = turn.prompt?.deref();
            if (!prompt?.length || !Array.isArray(data.messages) || prompt.length !== data.messages.length) return false;
            const proc = context().streamingProcessor;
            if (data.stream && (proc?.type !== turn.type || !proc.abortController?.signal)) return false;
            try { return JSON.stringify(prompt) === JSON.stringify(data.messages); }
            catch { return false; }
        },
    };
}
