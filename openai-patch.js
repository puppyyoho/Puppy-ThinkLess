// Insert in SillyTavern's chat completion handler AFTER custom YAML and
// exclusions, BEFORE serialization. Never copy the local marker upstream.
const prepare = `const puppyForward = (() => {
    const input = request.body;
    const tag = input.puppy_openai;
    if (!tag || tag.source !== input.chat_completion_source || tag.model !== input.model ||
        !['low', 'minimal'].includes(tag.effort) || !Array.isArray(requestBody.messages)) return;
    const native = tag.source === CHAT_COMPLETION_SOURCES.OPENAI;
    if (!native && tag.source !== CHAT_COMPLETION_SOURCES.CUSTOM) return;
    const google = tag.route === 'google';
    if (!google && tag.route !== (native ? 'openai' : 'standard')) return;
    const prefix = tag.source + '/' + tag.route + '/';
    const skip = prefix + 'skip';
    if (requestBody.model !== tag.model) return skip;
    const extra = requestBody.extra_body;
    const config = extra?.google?.thinking_config;
    const fields = ['thinking', 'reasoning', 'thinkingConfig', 'thinking_config', 'generationConfig', 'generation_config', 'reasoning_effort'];
    for (const obj of [requestBody, extra, extra?.google, requestBody.google]) {
        if (obj == null) continue;
        if (typeof obj !== 'object' || Array.isArray(obj)) return skip;
        for (const key of fields) {
            if (!Object.hasOwn(obj, key)) continue;
            if (!google && obj === requestBody && key === 'reasoning_effort' && obj[key] === tag.effort) continue;
            if (google && !native && obj === extra?.google && key === 'thinking_config') continue;
            return skip;
        }
    }
    if (native) {
        if (input.reasoning_effort !== tag.effort) return skip;
        if (google) {
            requestBody.extra_body = { ...extra, google: { ...extra?.google, thinking_config: { thinking_level: tag.effort } } };
        } else {
            requestBody.reasoning_effort = tag.effort;
        }
    } else if (google) {
        if (config?.thinking_level !== tag.effort || Object.keys(config).some(k => !['thinking_level','include_thoughts'].includes(k))) return skip;
    } else if (requestBody.reasoning_effort !== tag.effort) return skip;
    return prefix + tag.effort;
})();`;

const receipt = `if (puppyForward && fetchResponse.ok) {
    response.setHeader('X-Puppy-OpenAI-Forward', puppyForward);
}`;

// Only called on pinned release files. Older releases put fetch in a retry
// function, inside the same scope as the serialized request.
export function editOpenAiPatch(lines, remove = false) {
    const end = lines.findIndex(line => line.trim() === 'excludeKeysByYaml(requestBody, request.body.custom_exclude_body);') + 1;
    const fetch = lines.findIndex((line,i) => i > end && line.trim() === 'const fetchResponse = await fetch(endpointUrl, config);');
    if (!end || lines[end].trim() !== '}' || fetch < 0) throw new Error('Unsupported chat completion handler');
    for (const [at, block] of [[fetch, receipt], [end, prepare]]) {
        const indent = lines[at].match(/^ */)[0];
        const code = block.split('\n').map(line => indent + line);
        lines.splice(at + 1, remove ? code.length : 0, ...remove ? [] : code);
    }
}
