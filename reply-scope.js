const replyTypes = new Set(['normal', 'regenerate', 'swipe', 'continue']);

// ST filters the prompt into a new array, retaining the individual message
// objects. A side API can use the same model and type without sharing these.
export function trackReplies(ctx, host, observe, missed) {
    const { eventSource, eventTypes } = ctx;
    let prompts = new WeakMap();
    let legacyType, pending, expiry;
    const wrappers = new WeakMap();

    function clearPending() {
        clearTimeout(expiry);
        pending = undefined;
    }
    function expire() {
        if (!pending) return;
        const stopped = pending.signal?.aborted;
        clearPending();
        if (!stopped) missed();
    }
    function take(input, init) {
        if (!pending || typeof init?.body !== 'string' || init.method?.toUpperCase() !== 'POST') return;
        const { data, signal } = pending;
        if (signal && (signal.aborted || signal !== init.signal)) return;
        const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url, host.location.href);
        if (url.origin !== host.location.origin || url.pathname !== '/api/backends/chat-completions/generate') return;
        if (JSON.stringify(data) !== init.body) return;
        clearPending();
        return data;
    }
    // Observe ST's own call before retry/background extensions rewrite the
    // URL, body or signal. Their final response still goes to ST unchanged.
    function ensureObserver() {
        const previous = host.fetch;
        const existing = wrappers.get(previous);
        if (existing === previous) return;
        function wrapped(input, init) {
            let data;
            try { data = take(input, init); } catch { /* Let fetch handle invalid inputs. */ }
            const signal = data && init.signal;
            const request = previous.apply(this, arguments);
            if (data) {
                try { observe(data, signal, request); } catch { missed(); }
            }
            return request;
        }
        const observer = existing || wrapped;
        host.fetch = observer;
        wrappers.set(previous, observer);
        wrappers.set(observer, observer);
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
            try { ensureObserver(); } catch { return false; }
            pending = { data, signal };
            // Don't retain a cancelled request if another listener stops dispatch.
            expiry = setTimeout(expire, 30000);
            return true;
        },
    };
}
