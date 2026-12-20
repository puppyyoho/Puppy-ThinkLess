// The response clone may run ahead of ST. Count changes in this request's
// processor and chat message as progress even with automatic continuation off.
export function trackOutput(context, signal) {
    const proc = context().streamingProcessor;
    if (!signal || proc?.abortController?.signal !== signal) return;
    let length = proc.result?.length ?? 0;
    let rendered = 0;
    return (r, now) => {
        if (signal.aborted || proc.isStopped) return;
        const current = context();
        if (current.streamingProcessor !== proc) return;
        const next = proc.result?.length ?? 0;
        // Never turn a local display sample into a received token or arm continuation.
        if (r.first == null && next > length && proc.result.trim()) r.localAt ??= now;
        const visible = current.chat?.[proc.messageId]?.mes?.length ?? 0;
        if (r.first != null && (next !== length || visible !== rendered)) r.last = now;
        length = next;
        rendered = visible;
    };
}

// Use SillyTavern's own Stop and Continue controls. No prompt is replayed.
export function stallGuard(context, enabled, doc = document) {
    const { eventSource, eventTypes } = context();
    let revision = 0;
    let ticket;
    function cancel() {
        revision++;
        if (ticket) {
            ticket.r.resumeState = '续写已取消';
            ticket.resolve();
            ticket = null;
        }
    }
    for (const key of ['CHAT_CHANGED','GENERATION_STARTED','MESSAGE_DELETED','MESSAGE_EDITED','MESSAGE_SWIPED','MESSAGE_SENT','CHATCOMPLETION_SOURCE_CHANGED']) {
        if (eventTypes[key]) eventSource.on(eventTypes[key], cancel);
    }
    // A manual Stop always aborts the original processor's signal. During the
    // short handover, cancel if the user presses Stop, Send, or Escape again.
    doc.addEventListener('pointerdown', e => {
        if (ticket && e.target.closest?.('#mes_stop,#send_but,#option_continue,#mes_continue')) cancel();
    }, true);
    doc.addEventListener('keydown', e => {
        if (ticket && ['Escape','Enter'].includes(e.key)) cancel();
    }, true);

    function arm(r, d, signal) {
        if (!enabled() || !r.stream || !signal || signal.aborted || (d.n ?? 1) > 1 ||
            !['normal','regenerate','swipe'].includes(d.type)) return;
        const c = context();
        const proc = c.streamingProcessor;
        if (!proc || proc.abortController?.signal !== signal || proc.type !== d.type || c.groupId != null ||
            !c.chatId || !c.chatCompletionSettings || !c.getChatCompletionModel) return;
        const startRev = revision;
        const chatId = c.chatId;
        const charId = c.characterId;
        const source = d.chat_completion_source;
        const model = d.model;
        const endpoint = source === 'openai' ? 'reverse_proxy' : 'custom_url';
        const server = c.chatCompletionSettings[endpoint];
        if (source === 'openai' && (d.reverse_proxy || '') !== (server || '')) return;
        const same = now => enabled() && revision === startRev && now.chatId === chatId &&
            now.characterId === charId && now.groupId == null && now.mainApi === 'openai' &&
            now.chatCompletionSettings?.chat_completion_source === source &&
            now.getChatCompletionModel?.() === model &&
            (!['custom','openai'].includes(source) || now.chatCompletionSettings[endpoint] === server);
        const ready = () => {
            const button = doc.querySelector('#option_continue');
            return button && !button.disabled && !doc.querySelector('#send_textarea')?.value?.trim() &&
                !doc.querySelector('#chat .mes.last_mes .edit_textarea');
        };
        r.watch = true;
        return function check(seconds) {
            if (r.statsLost || r.localAt != null || !r.wrote || r.ambiguous || r.malformed || (r.chars != null && (!r.closed || r.chars < r.words)) || r.resumeState || r.finish || r.error || r.tools || signal.aborted ||
                r.last == null || seconds - r.last < 10 || ticket || revision !== startRev) return;
            const now = context();
            const msg = now.chat?.at(-1);
            if (!same(now) || now.streamingProcessor !== proc || proc.isStopped || proc.isFinished ||
                proc.messageId !== now.chat.length - 1 || !msg || msg.is_user || msg.is_system ||
                !msg.mes?.trim() || msg.mes.trim() === '...' || proc.toolCalls?.length ||
                proc.result?.length !== r.received || !ready()) return;
            if (r.closed && !r.afterPreset) return;
            const swipe = msg.swipe_id;
            const task = {r};
            r.handover = new Promise(resolve => { task.resolve = resolve; });
            ticket = task;
            r.resumeState = '停顿 10 秒，准备续写';
            if (!now.stopGeneration() || !signal.aborted) {
                ticket = null;
                task.resolve();
                r.resumeState = '无法停止，跳过续写';
                return;
            }
            // Wait for onFinishStreaming, message persistence and processor release.
            let ticks = 0;
            const wait = () => {
                if (ticket !== task) return;
                const next = context();
                if (!same(next) || next.chat.at(-1) !== msg || msg.swipe_id !== swipe ||
                    !msg.mes?.trim() || !ready() || (next.streamingProcessor && next.streamingProcessor !== proc)) {
                    cancel();
                    return;
                }
                if (next.streamingProcessor === proc) {
                    if (++ticks >= 100) { cancel(); return; }
                    setTimeout(wait, 100);
                    return;
                }
                ticket = null;
                r.resumeState = '已尝试续写';
                task.resolve();
                doc.querySelector('#option_continue').click();
            };
            setTimeout(wait, 250);
        };
    }
    return {arm, cancel};
}
