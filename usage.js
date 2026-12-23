// Keep provider response identifiers in memory only, scoped to one observed stream.
const streams = new WeakMap();
const valid = n => Number.isSafeInteger(n) && n >= 0;

function count(...values) {
    for (const value of values) {
        const n = typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value) : value;
        if (valid(n)) return n;
    }
}

function currentResponse(data, r) {
    // A Responses API event may have its own event ID. Prefer the response's ID.
    const id = data?.response?.id ?? data?.interaction?.id ?? data?.responseId ??
        data?.response_id ?? data?.interaction_id ?? data?.id;
    if (typeof id !== 'string' || !id.trim()) return true;
    const stream = streams.get(r);
    if (!stream) {
        streams.set(r,{id,previous:new Set()});
        return true;
    }
    if (stream.id === id) return true;
    // A late usage trailer from an abandoned attempt cannot reclaim the request.
    if (stream.previous.has(id)) return false;
    stream.previous.add(stream.id);
    stream.id = id;
    for (const field of ['nativeThoughts','compatThoughts','thoughts','total','candidates','fragmentUnits']) {
        delete r[field];
    }
    return true;
}

// Snapshots replace earlier values from the same source. A reported native
// zero is authoritative even when a compatibility trailer arrives later.
export function collectUsage(data, r) {
    if (!currentResponse(data,r)) return false;
    for (const source of [data, data?.response, data?.interaction]) {
        if (!source) continue;
        const u = source.usage;
        const total = count(u?.completion_tokens, u?.output_tokens, u?.completionTokens, u?.outputTokens);
        if (total != null) r.total = total;
        for (const m of [u, u?.usage_metadata, u?.usageMetadata, source.usage_metadata, source.usageMetadata]) {
            if (!m || typeof m !== 'object') continue;
            const native = count(m.thoughtsTokenCount, m.thoughts_token_count, m.total_thought_tokens);
            const compat = count(m.completion_tokens_details?.reasoning_tokens, m.output_tokens_details?.reasoning_tokens,
                m.completionTokensDetails?.reasoningTokens, m.outputTokensDetails?.reasoningTokens,
                m.completion_tokens_details?.thinking_tokens, m.output_tokens_details?.thinking_tokens,
                m.reasoning_tokens, m.reasoningTokens, m.thinking_tokens, m.thoughts_tokens);
            if (native != null) r.nativeThoughts = native;
            if (compat != null) r.compatThoughts = compat;
            if (native != null || compat != null) r.thoughts = r.nativeThoughts ?? r.compatThoughts;
            const candidates = count(m.candidatesTokenCount, m.candidates_token_count);
            if (candidates != null) r.candidates = candidates;
        }
    }
    return true;
}
