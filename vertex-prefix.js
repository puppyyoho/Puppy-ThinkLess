// ST strips prompt IDs from outgoing messages. Match the active preset in
// order, without evaluating macros or copying its text into plugin settings.
function fixedText(text, ctx) {
    if (typeof text !== 'string') return '';
    const expanded = text.replace(/\{\{(user|char)\}\}/gi, (token,key) =>
        (key.toLowerCase()==='user' ? ctx.name1 : ctx.name2) || token);
    return /\{\{|<%|\{%/.test(expanded) ? '' : expanded.trim();
}

function plainSystem(m) {
    return m?.role === 'system' && typeof m.content === 'string' &&
        Object.keys(m).every(k=>k==='role' || k==='content');
}

// Only move a consecutive run ending at a complete template. Ignore inline
// examples of tags, but never cut a multi-message block or a code fence.
function templateLength(rows, prompts, suffix, ctx) {
    const stack = [];
    let length = 0, template = false, fence = '';
    // Always leave the last instruction in place for ST and the preset footer.
    for (let i=0; i<rows.length-1 && i<suffix.length-1; i++) {
        const p = prompts.get(rows[i].identifier);
        const m = suffix[i];
        if (!p || p.marker || p.system_prompt !== false || p.role !== 'system' ||
            p.injection_position || p.injection_trigger?.length || !plainSystem(m)) break;
        const text = fixedText(p.content,ctx);
        if (!text || text !== m.content.trim() || /<composition_session\b/i.test(text)) break;
        const body = text.replace(/<!--[\s\S]*?-->/g,'');
        if (/<!--|-->/.test(body)) break;
        for (const line of body.split('\n')) {
            const marker = line.trim().match(/^(\x60{3,}|~{3,})/);
            if (marker) {
                if (!fence) fence = marker[1];
                else if (marker[1]===fence) fence = '';
                continue;
            }
            if (fence) continue;
            const tag = line.trim().match(/^<(\/?)([\p{L}_][\p{L}\p{N}_.:-]*)(?:\s+[^<>]*)?>$/u);
            if (tag && !line.trim().endsWith('/>')) {
                if (!tag[1]) stack.push(tag[2]);
                else if (stack.pop()!==tag[2]) return length;
            }
            if (/\b(?:phase|step)\b|创作记录|剧情分析|思维链|<story[-_]record\b/i.test(line)) template = true;
        }
        if (template && !stack.length && !fence) {
            length = i+1;
            template = false;
        }
    }
    return length;
}

export function vertexPrefixPlan(request,ctx) {
    const cfg = ctx?.chatCompletionSettings;
    const messages = request.messages;
    if (request.chat_completion_source !== 'vertexai' || cfg?.chat_completion_source !== 'vertexai' ||
        !['normal','regenerate','swipe'].includes(request.type) || request.json_schema ||
        !Array.isArray(messages) || !Array.isArray(cfg.prompts) || !Array.isArray(cfg.prompt_order)) return;
    if (cfg.squash_system_messages) return {note:'已合并系统消息，保留原顺序'};
    const group = ctx.groupId != null && ctx.groupId !== '';
    const start = fixedText(group ? cfg.new_group_chat_prompt : cfg.new_chat_prompt,ctx);
    const marker = m=>plainSystem(m) && m.content.trim()===start;
    const anchor = messages.findIndex(marker);
    const last = messages.findLastIndex(m=>m?.role==='user' || m?.role==='assistant');
    if (!start || anchor<0 || anchor!==messages.findLastIndex(marker) || last<=anchor ||
        messages.slice(anchor).some(m=>m?.role==='tool' || m?.tool_calls || m?.function_call)) return;
    // Vertex may promote leading system messages to systemInstruction.
    if (request.use_sysprompt && messages.slice(0,anchor).every(m=>m.role==='system')) return;

    const order = cfg.prompt_order.find(o=>String(o?.character_id)==='100001')?.order;
    if (!Array.isArray(order)) return;
    const rows = order.filter(row=>row?.enabled);
    const history = rows.findIndex(row=>row.identifier==='chatHistory');
    if (history<0 || history!==rows.findLastIndex(row=>row.identifier==='chatHistory')) return;
    const prompts = new Map(cfg.prompts.filter(Boolean).map(p=>[p.identifier,p]));
    const from = last+1;
    const count = templateLength(rows.slice(history+1),prompts,messages.slice(from),ctx);
    if (!count) return;
    return {anchor,from,count,note:'已前置固定模板 '+count+' 条'};
}
