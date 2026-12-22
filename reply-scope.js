import { foregroundReplies } from './foreground.js?v=2.9.3';

const replyTypes = new Set(['normal', 'regenerate', 'swipe', 'continue']);

// ST filters the prompt into a new array, retaining the individual message
// objects. A side API can use the same model and type without sharing these.
export function trackReplies(ctx, host, observe, missed, monitoring = () => true) {
    const { eventSource, eventTypes } = ctx;
    let prompts = new WeakMap();
    let legacyType, pending, expiry;
    const foreground = foregroundReplies(on, () => host.SillyTavern?.getContext?.() ?? ctx, replyTypes, monitoring, (data, local) => {
        clearPending();
        if (!monitoring()) return;
        try { observe(data, undefined, undefined, {local, passive:true}); } catch { missed(); }
    });

    function clearPending() {
        clearTimeout(expiry);
        const ticket = pending;
        pending = undefined;
        // A later hook may already own fetch. Never undo its installation.
        if (!ticket) return;
        try {
            if (host.fetch === ticket.observer) host.fetch = ticket.previous;
        } catch { /* A locked wrapper with no ticket only forwards calls. */ }
    }
    function expire() {
        if (!pending) return;
        const stopped = pending.signal?.aborted;
        clearPending();
        if (!stopped) missed();
    }
    function take(input, init) {
        if (!pending || typeof init?.body !== 'string' || init.method?.toUpperCase() !== 'POST') return;
        const { data, signal, passive } = pending;
        if (signal && (signal.aborted || signal !== init.signal)) return;
        const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url, host.location.href);
        // URL.origin may be "null" for tauri:// origins. Compare the scheme
        // and authority explicitly so another custom origin cannot match.
        const page = new URL(host.location.href);
        if (url.protocol !== page.protocol || url.host !== page.host ||
            url.pathname !== '/api/backends/chat-completions/generate') return;
        if (JSON.stringify(data) !== init.body) return;
        foreground.clear();
        clearPending();
        return {data, passive};
    }
    // Preserve properties of the installed fetch (other extensions may check markers
    // periodically). Restore it before forwarding ST's request so retries and
    // rewritten requests stay inside the same observed promise.
    function wrap(previous) {
        const observer = new Proxy(previous, {
            apply(target, receiver, args) {
                if (pending?.observer !== observer) return Reflect.apply(target, receiver, args);
                let match;
                try { match = take(args[0], args[1]); } catch { /* Let fetch validate its arguments. */ }
                const signal = match && args[1].signal;
                const request = Reflect.apply(target, receiver, args);
                if (match) {
                    try { observe(match.data, signal, request, {passive:match.passive}); } catch { missed(); }
                }
                return request;
            },
        });
        return observer;
    }
    function on(name, fn) {
        if (eventTypes[name]) eventSource.on(eventTypes[name], fn);
    }
    on('GENERATION_STARTED', (type, options, dryRun) => {
        // Early 1.13 releases omit type from the chat completion settings.
        if (dryRun) return;
        if (replyTypes.has(type)) {
            prompts = new WeakMap();
            clearPending();
        }
        legacyType = type;
    });
    function remember(getPrompt, dryRun) {
        const prompt = getPrompt();
        if (dryRun || !Array.isArray(prompt)) return;
        foreground.remember(getPrompt, legacyType);
        const ticket = { type: legacyType, count: 0 };
        for (const message of prompt) {
            if (!message || typeof message !== 'object') continue;
            prompts.set(message, ticket);
            ticket.count++;
        }
    }
    if (eventTypes.GENERATE_AFTER_DATA) {
        on('GENERATE_AFTER_DATA', (data, dryRun) => remember(() => data?.prompt, dryRun));
    } else {
        on('CHAT_COMPLETION_PROMPT_READY', data => remember(() => data?.chat, data?.dryRun));
    }
    function reset() {
        prompts = new WeakMap();
        legacyType = undefined;
        clearPending();
    }
    on('CHAT_CHANGED', reset);
    on('GENERATION_STOPPED', reset);

    return {
        copied: data => !!host.__TAURITAVERN__ && !pending && foreground.copied(data, true),
        claim(data) {
            const messages = data?.messages;
            if (!Array.isArray(messages) || !messages.length) return false;
            const ticket = prompts.get(messages[0]);
            const original = ticket && ticket.count === messages.length &&
                messages.every(message => prompts.get(message) === ticket);
            if (!original) {
                // Keep TT copies read-only. For ST require the complete foreground request.
                if (host.__TAURITAVERN__ || pending || !foreground.copied(data)) return false;
            } else {
                if (!replyTypes.has(data.type ?? ticket.type)) return false;
                if (data.json_schema) {
                    foreground.clear();
                    for (const message of messages) prompts.delete(message);
                    return false;
                }
            }
            prompts = new WeakMap();
            foreground.claimed();
            return true;
        },
        expect(data, signal, passive = false) {
            clearPending();
            try {
                // A getter may delegate to whatever its setter receives. Wrapping
                // that getter's result can make every request recurse forever.
                const descriptor = Object.getOwnPropertyDescriptor(host, 'fetch');
                if (descriptor?.get || descriptor?.set) return false;
                const previous = host.fetch;
                const observer = wrap(previous);
                host.fetch = observer;
                pending = { data, signal, previous, observer, passive };
            } catch { return false; }
            // Don't retain a cancelled request if another listener stops dispatch.
            expiry = setTimeout(expire, 30000);
            return true;
        },
    };
}
