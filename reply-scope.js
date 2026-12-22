const replyTypes = new Set(['normal', 'regenerate', 'swipe', 'continue']);

// ST filters the prompt into a new array, retaining the individual message
// objects. A side API can use the same model and type without sharing these.
export function trackReplies(ctx) {
    const { eventSource, eventTypes } = ctx;
    let prompts = new WeakMap();
    let legacyType, pending, expiry;

    function clearPending() {
        clearTimeout(expiry);
        pending = undefined;
    }
    function on(name, fn) {
        if (eventTypes[name]) eventSource.on(eventTypes[name], fn);
    }
    on('GENERATION_STARTED', (type, options, dryRun) => {
        // Early 1.13 releases omit type from the chat completion settings.
        if (!dryRun) legacyType = type;
    });
    function remember(prompt, dryRun) {
        if (dryRun || !Array.isArray(prompt)) return;
        const ticket = { type: legacyType, count: 0 };
        for (const message of prompt) {
            if (!message || typeof message !== 'object') continue;
            prompts.set(message, ticket);
            ticket.count++;
        }
    }
    if (eventTypes.GENERATE_AFTER_DATA) {
        on('GENERATE_AFTER_DATA', (data, dryRun) => remember(data?.prompt, dryRun));
    } else {
        on('CHAT_COMPLETION_PROMPT_READY', data => remember(data?.chat, data?.dryRun));
    }
    function reset() {
        prompts = new WeakMap();
        legacyType = undefined;
        clearPending();
    }
    on('CHAT_CHANGED', reset);
    on('GENERATION_STOPPED', reset);

    return {
        claim(data) {
            const messages = data?.messages;
            if (!Array.isArray(messages) || !messages.length) return false;
            const ticket = prompts.get(messages[0]);
            if (!ticket || ticket.count !== messages.length ||
                !messages.every(message => prompts.get(message) === ticket)) return false;
            for (const message of messages) prompts.delete(message);
            return !data.json_schema && replyTypes.has(data.type ?? ticket.type);
        },
        expect(data, signal) {
            clearPending();
            pending = { data, signal };
            // Don't retain a cancelled request if another listener stops dispatch.
            expiry = setTimeout(clearPending, 30000);
        },
        take(init) {
            if (!pending || (pending.signal && init.signal !== pending.signal)) return;
            // Match the final body after other settings listeners have run.
            // No marker is added to the payload, including in observe-only mode.
            const { data } = pending;
            if (JSON.stringify(data) !== init.body) return;
            clearPending();
            return data;
        },
    };
}
