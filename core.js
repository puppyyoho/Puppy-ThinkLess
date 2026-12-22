import { readRoute } from './model-route.js?v=2.9.0';
import { nativeTargetMatches, nativeRoute } from './native.js?v=2.9.2-tt.1';

// Pure request and response helpers. The host supplies its own YAML parser.
export const defaults = {
    mode: 'low', helium:'minimal', budget: 0, preserve: true, words: 1500, usage: false, monitor: true, resume: false, alias: '',
    transport: 'standard', openaiTransport:'standard', tagMode: 'auto', tagName: 'story-record', protection:'normal', composition:false,
};

export const families = ['Neon','Carbon','Hydrogen','Helium'];
export function modelFamily(model) {
    if (typeof model !== 'string') return;
    const id = model.trim().toLowerCase();
    const match = id.match(/(?:^|[^a-z0-9])gemini[._ -]*(?:4[._ -]*)?(neon|carbon|hydrogen|helium)(?:$|[^a-z0-9])/);
    if (match) return families.find(f=>f.toLowerCase()===match[1]);
    // With a relay prefix, the model name usually comes last.
    let best=-1, family;
    for (const f of families) {
        const index=id.lastIndexOf(f.toLowerCase());
        if (index>best) { best=index; family=f; }
    }
    return family;
}

export function effortFor(model,s) {
    return modelFamily(model)==='Helium' && s.helium!=='low' ? 'minimal' : 'low';
}

// ST's native Google adapter expects "min". The beta.3 patch on older
// installations expects "minimal". Never use the menu as proof of delivery.
export function vertexEffort(effort, menu) {
    if (effort!=='minimal') return effort;
    const oldMenu=menu?.querySelector('optgroup[label="Gemini 3.7"]')
        && !menu.querySelector('optgroup[label="Gemini 4"], optgroup[data-mode="full"] option[value="gemini-helium"]');
    return oldMenu ? 'minimal' : 'min';
}

// Resolve per request. Never overwrite a profile's saved protection and footer.
export function effectiveSettings(s) {
    return s.mode==='params'
        ? {...s,preserve:true,protection:'check',composition:false,usage:false}
        : s;
}

export function vertexConfirmed(row,response) {
    if (row.route!=='vertex' || !response.ok || !['minimal','low'].includes(row.effort)) return false;
    return response.headers?.get('X-Puppy-Vertex-Thinking')===row.effort.toUpperCase();
}

// The marker travels only to SillyTavern. Confirm the exact source, protocol
// and level on this request, never infer acceptance by the upstream model.
export function forwardingResult(row,response) {
    if (row.nativeForward) return;
    if (vertexConfirmed(row,response)) return 'sent';
    if (!response.ok || !['minimal','low'].includes(row.effort) || !row.openaiMarked) return;
    if (!['openai','standard','google'].includes(row.route)) return;
    const prefix = (row.openai ? 'openai' : 'custom') + '/' + row.route + '/';
    const receipt = response.headers?.get('X-Puppy-OpenAI-Forward');
    if (receipt === prefix + row.effort) return 'sent';
    if (receipt === prefix + 'skip') return 'skip';
}

export function isOpenRouter(data) {
    if (data?.chat_completion_source === 'openrouter') return true;
    if (data?.chat_completion_source !== 'custom' || !data.custom_url) return false;
    try {
        const url = new URL(data.custom_url);
        return url.origin === 'https://openrouter.ai' && /^\/api\/v1\/*$/.test(url.pathname);
    } catch { return false; }
}

export function matches(data, settings) {
    if (!['custom','openai','vertexai','openrouter'].includes(data?.chat_completion_source) || typeof data.model !== 'string') return false;
    const id = data.model.trim().toLowerCase();
    return Boolean(id) && (id === settings.alias?.trim().toLowerCase() || !!modelFamily(id));
}

// Statistics have a wider scope than request modification. "observe" is
// derived for one request only, never stored as the user's selected mode.
export function requestSettings(data, s, yaml, backend = 'legacy') {
    if (s.mode === 'off') return;
    s=effectiveSettings(s);
    const source = data?.chat_completion_source;
    const modern = backend !== 'legacy' && !isOpenRouter(data) && ['vertexai','openai','custom'].includes(source);
    if (!modern && !['openai','custom'].includes(source)) return matches(data,s) ? s : undefined;
    let control = matches(data,s);
    if (modern) {
        const tauri = backend === 'tauri';
        if ((backend === 'native' || tauri) && control && nativeTargetMatches(data,yaml,tauri)) {
            // TT maps Gemini 4 MINIMAL to LOW on Vertex. Keep saved preferences for other sources.
            if (tauri && source === 'vertexai') s = {...s,helium:'low'};
            return {...s,nativeForward:true,tauriForward:tauri};
        }
        control = false;
    } else if (control && source === 'custom' && data.custom_include_body) {
        try {
            const body = parseBody(data.custom_include_body,yaml);
            if (Object.hasOwn(body,'model') && body.model !== data.model) control = false;
        } catch { control = false; }
    }
    if (control) return s;
    if (!s.monitor || data.json_schema || ['quiet','impersonate'].includes(data.type)) return;
    return {...s,mode:'observe',protection:'check',usage:false,resume:false,composition:false};
}

const tagPattern = /^[\p{L}][\p{L}\p{N}_.:-]{0,47}$/u;
export function parseTagName(value) {
    if (typeof value !== 'string') return '';
    const name = value.trim().replace(/^<([^<>]+)>$/, '$1').trim();
    return tagPattern.test(name) ? name : '';
}

export function normalize(old = {}) {
    const s = { ...defaults, ...old };
    s.composition = old.composition === true;
    s.monitor ??= defaults.monitor;
    if (!old.revision && [32,64].includes(Number(s.budget))) s.budget = 0;
    s.revision = 13;
    s.budget = Math.max(0, Math.min(8192, Math.round(Number(s.budget) || 0)));
    s.words = Math.max(0, Math.min(20000, Math.round(Number(s.words) || 0)));
    s.tagName = parseTagName(s.tagName) || defaults.tagName;
    // Keep custom choices made in beta.1, which did not have a mode switch.
    if (!['auto','manual'].includes(old.tagMode)) {
        s.tagMode = s.tagName === defaults.tagName ? 'auto' : 'manual';
    }
    if (!['standard','google'].includes(s.transport)) s.transport = 'standard';
    if (s.openaiTransport!=='google') s.openaiTransport='standard';
    if (!['low','soft','prompt','direct','preset','params','off'].includes(s.mode)) s.mode = 'low';
    if (s.helium!=='low') s.helium='minimal';
    if (!['check','normal','strong','full'].includes(s.protection)) s.protection = 'normal';
    return s;
}

// Only output-oriented system/developer markup is useful here. Never mine
// user turns, assistant history, hidden reasoning or tool payloads for tags.
const recognizable = /^(?:story[-_]?(?:record|analysis)|(?:plot|scene|character|narrative)[-_]?analysis|creative?[-_]?record|创作记录|剧情分析|剧情推演|情节分析|故事记录|创作分析|角色分析)$/i;
const reserved = /^(?:story|main|body|text|content|response|reply|answer|final|output|narrative|message|正文|文本|回复|故事|剧情|对话|内容|世界书|人物设定|状态栏|html|head|title|script|style|div|section|span|details|summary|p|hr|br|b|i|em|strong|ul|ol|li|h[1-6]|table|tr|td|code|pre|system|user|assistant|example|context|history|worldinfo|character|rules|instructions?|format|template|status|memory)$/i;
const description = /创作记录|创作分析|剧情分析|剧情推演|故事记录|情节分析|角色分析|创作思路|剧情构思|思维链|可见分析|写作思路|story record|plot analysis/i;

function* presetTexts(messages, skipExamples = false) {
    for (const m of Array.isArray(messages) ? messages : []) {
        if (!['system','developer'].includes(m?.role)) continue;
        if (skipExamples && /^example_(user|assistant)$/i.test(m.name)) continue;
        if (typeof m.content === 'string') yield m.content;
        else if (Array.isArray(m.content)) {
            for (const p of m.content) if (typeof p?.text === 'string' && (!skipExamples || !p.type || p.type==='text')) yield p.text;
        }
    }
}

export function tagCandidates(messages, composition = false) {
    const found = new Map();
    for (const text of presetTexts(messages,composition)) {
        for (const match of text.matchAll(/<([\p{L}][\p{L}\p{N}_.:-]{0,47})(?:\s+[^<>\n]{0,160})?>/gu)) {
            const name = match[1], id = name.toLowerCase();
            if (composition && id === 'composition_session') continue;
            if (reserved.test(id) || found.has(id) || match[0].endsWith('/>')) continue;
            const end = match.index + match[0].length;
            const before = text.slice(Math.max(0,match.index-36),match.index).replace(/\r?\n[ \t]*$/, ' ').split(/[<>。；\n]/).pop();
            const after = text.slice(end,end+36).split(/[<>。；\n]/)[0];
            if (/(?:不要|禁止|不得|无需|避免|不要使用|不可|do not|never)\s*(?:使用|输出|添加|生成|显示)?\s*$/i.test(before)) continue;
            if (/(?:正文|主文|最终回复|故事内容|故事正文)\s*[:：]?\s*$/.test(before) || /^\s*(?:正文|主文|故事内容)/.test(after)) continue;
            const contextual = description.test(before.split(/[，,]/).pop()) || description.test(after.split(/[，,]/)[0]);
            const outline = composition && /^[#>*\s-]*(?:phase|step)\b/i.test(text.slice(end,end+96)) &&
                text.indexOf('</'+name+'>',end) !== -1;
            if (recognizable.test(id) || contextual || outline ||
                /^(?:analysis|plan|planning|thinking|think|cot|outline|思维链|思考|构思)$/i.test(id) &&
                /(?:输出|格式|标签|写入|展示|可见|包裹|output|format|write)/i.test(before + after)) {
                found.set(id,name);
                if (found.size >= 16) return [...found.values()];
            }
        }
    }
    return [...found.values()];
}

// Read common Chinese word counts, including 两千五百 and 三千五.
function wordCount(value) {
    if (/^\d+$/.test(value)) return Number(value);
    const digits = '零一二三四五六七八九';
    const units = {十:10,百:100,千:1000,万:10000};
    let sum = 0, pending = 0, last = Infinity, zero = false;
    for (const ch of value.replaceAll('两','二').replaceAll('〇','零')) {
        const unit = units[ch];
        if (unit) {
            if (unit >= last || (!pending && !(unit === 10 && !sum))) return 0;
            sum += (pending || 1) * unit;
            last = unit;
            pending = 0;
            zero = false;
        } else {
            if (pending) return 0;
            pending = digits.indexOf(ch);
            if (!pending) zero = true;
        }
    }
    return sum + pending * (sum && !zero ? last / 10 : 1);
}

const amount = '(?:[0-9]{1,5}|[零〇一二三四五六七八九两十百千万]{1,12})';
const wordRule = new RegExp('(?<![0-9.])(?:(至少|不少于|不低于|最少|最低|下限|≥|>=)\\s*(?:为|是|需|写满|写|[:：])?\\s*)?(' + amount +
    ')\\s*(?:字?\\s*[-~–—至到]\\s*(' + amount + '))?\\s*(?:个)?(?:汉)?字(以上|起)?','g');

// Limit each match to the nearby section. Stop at unrelated tags/headings.
function presetBounds(text, names) {
    const anchors = new RegExp(description.source + '|<([\\p{L}][\\p{L}\\p{N}_.:-]{0,47})(?:\\s+[^<>\\n]{0,160})?>','giu');
    let minimum = 0, maximum = Infinity;
    const clean = text.normalize('NFKC').replace(/\r\n?/g,'\n').replace(/(\d),(?=\d{3}(?!\d))/g,'$1').replaceAll('>=','≥');
    for (const match of clean.matchAll(anchors)) {
        if (match[1] && !names.has(match[1].toLowerCase())) continue;
        const start = match.index + match[0].length;
        const part = clean.slice(start,start+140).split(/\n\s*\n|[。;<>]|正文|主文|全文|全篇|总字数|总篇幅|整个回复|回复总|故事内容|状态栏|世界书|角色卡|每条回复/)[0]
            .split('\n').slice(0,3).join(' ');
        for (const rule of part.matchAll(wordRule)) {
            if (!rule[1] && !rule[3] && !rule[4]) continue;
            const lower = wordCount(rule[2]);
            const upper = rule[3] ? wordCount(rule[3]) : Infinity;
            if (!lower || lower > upper) continue;
            minimum = Math.max(minimum, lower);
            maximum = Math.min(maximum, upper);
        }
    }
    return {minimum,maximum};
}

// Only use one explicit, closed output template. A heading elsewhere in a
// character card, a chat turn or a rival template isn't a section quota.
function templateSections(messages, name, footerTag) {
    if (!name || !/^[\p{L}][\p{L}\p{N}_.:-]{0,47}$/u.test(name)) return 0;
    const tag = name.replaceAll('.', '\\.');
    const marker = new RegExp('<(/?)' + tag + '(?:\\s+[^<>\\n]{0,160})?>', 'giu');
    let body;
    for (const original of presetTexts(messages)) {
        // The final instruction mentions the opening tag, but isn't another template.
        const text = footerTag && original.includes('<composition_session>')
            ? original.replace(compositionFooter(footerTag),'') : original;
        let start;
        for (const hit of text.matchAll(marker)) {
            if (body != null) return 0;
            if (!hit[1]) {
                if (start != null) return 0;
                start = hit.index + hit[0].length;
            } else {
                if (start == null) return 0;
                body = text.slice(start,hit.index);
            }
        }
        if (start != null && body == null) return 0;
    }
    if (!body || /[0-9０-９零〇一二三四五六七八九两十百千万]\s*(?:个)?(?:汉)?字|任选|可选|按需|二选一|择一/.test(body)) return 0;
    const lines = body.split(/\r?\n/).map(line => line.trim().replace(/^[#>*\s-]+/, ''));
    // Never add nested Steps to their parent Phase count.
    for (const heading of [/^phase\b/i, /^step\b/i, /^【[^】\n]{1,32}】/]) {
        const count = lines.filter(line => heading.test(line)).length;
        if (count >= 2) return count <= 12 ? count : 0;
    }
    return 0;
}

function compositionFooter(name) {
    return `<composition_session>
  <preparation status="complete"/>
  <document name="${name}" status="pending" scope="full"/>
  <document name="narrative" status="awaiting_record"/>
</composition_session>

Continue directly with <${name}>.

Treat every Phase and Step as an independent, full-length writing assignment. Develop each entry from its specific subject, examining relevant contextual evidence, underlying motivations, unresolved tensions and narrative implications wherever appropriate.

Write each entry in substantial, fully developed paragraphs. Explore the subject beyond its most immediate interpretation, allowing complexity, uncertainty and alternative possibilities to emerge naturally.

All prescribed minimum token requirements apply independently to the actual written content of each Step. Each minimum is a lower bound, never a target for compression.

Complete the entire creative record at full depth before proceeding to the narrative.`;
}

export function compositionEnabled(s) {
    return s.composition === true && s.preserve && !['off','params','observe'].includes(s.mode) && s.protection !== 'check';
}

function resolveFooter(messages, type, tags) {
    if (['continue','quiet','impersonate'].includes(type)) return {footerTag:'',footerSkip:'非新回复'};
    const name = tags.length===1 ? parseTagName(tags[0]) : '';
    if (!name) return {footerTag:'',footerSkip:tags.length>1 ? '多个候选' : '未识别标签'};
    for (const text of presetTexts(messages,true)) {
        if (/<composition_session\b/i.test(text) && !text.includes(compositionFooter(name))) {
            return {footerTag:'',footerSkip:'预设已有创作底部'};
        }
    }
    return {footerTag:name,footerSkip:''};
}

export function withPresetMinimum(s, messages, type) {
    const compose = compositionEnabled(s);
    if (!s.preserve || (!s.words && !compose) || !Array.isArray(messages)) return s;
    const tags = s.tagMode === 'auto' ? tagCandidates(messages,compose) : [s.tagName || defaults.tagName];
    if (compose) s = {...s,...resolveFooter(messages,type,tags)};
    if (!s.words) return s;
    const names = new Set(tags.map(t => t.toLowerCase()));
    let min = 0, max = Infinity;
    for (const body of presetTexts(messages)) {
        const {minimum,maximum} = presetBounds(body,names);
        min = Math.max(min,minimum);
        max = Math.min(max,maximum);
    }
    // Keep the user's floor when the preset's own ranges contradict each other.
    if (s.protection === 'full') {
        const words = min > max ? s.words : Math.max(min, s.words);
        const visibleTag = tags.length === 1 ? tags[0] : undefined;
        const sections = !min && max === Infinity ? templateSections(messages, visibleTag, s.footerTag) : 0;
        return {...s, words, lengthConflict: min > max || words > max, visibleTag, sections};
    }
    // With contradictory rules, leave the preset intact and avoid adding a third number.
    const words = min > max ? 0 : Math.min(max, Math.max(min, s.words));
    return words === s.words ? s : {...s,words};
}

function baseInstructions(s) {
    if (['off','params','observe'].includes(s.mode)) return [];
    const lines = [];
    if (s.mode === 'direct' && !s.footerTag) lines.push('直接从预设指定的第一个可见栏目开始创作，按原顺序完成所有栏目和正文。');
    if (s.mode === 'soft' || s.mode === 'prompt') {
        lines.push('仅对模型后台、不写入回复的内部推理设置 ' + s.budget + ' tokens 的软目标。此目标不限制任何可见输出，包括预设要求的分析、记录和正文。');
    }
    const prefix = lines.length;
    if (s.preserve && s.protection !== 'check') {
        const full = s.protection === 'full';
        const name = s.tagMode === 'manual' ? s.tagName : s.visibleTag;
        const section = full && name ? '标签名为「' + name + '」的可见创作记录'
            : s.tagMode === 'manual' ? '<' + s.tagName + '> 中的可见创作记录' : '可见的创作记录或剧情分析';
        const goal = !s.words ? '' : full
            ? '该栏目各段合计至少 ' + s.words + ' 字。' + (s.lengthConflict ? '若篇幅要求冲突，优先满足此下限。' : '')
            : '该栏目以至少 ' + s.words + ' 字为目标，预设有更具体的范围或分段要求时遵循预设。';
        const structure = full && s.words ? '标签、顺序和分段' : '标签、顺序、分段和篇幅';
        lines.push('若预设要求输出' + section + '，请保留其' + structure + '。' + goal
            + '正文另计，保持原定长度。不要新增预设未要求的栏目。');
        if (full) {
            const spread = s.sections > 1 && s.words >= 50 * s.sections
                ? '按既有的 ' + s.sections + ' 个分段安排篇幅，平均每段约 ' + Math.ceil(s.words / s.sections) + ' 字，可按内容轻重调剂。'
                : '按各段内容分配篇幅，为后半部分留足空间。';
            const depth = s.footerTag ? '' : '每段围绕自己的主题写出本轮具体细节及其影响，例如角色能观察到的变化、动机或情节衔接。结尾各段同样展开，避免只列标题、复述前文或重复凑字。';
            lines.push(spread + depth + '按原格式闭合标签。正文的精简要求只用于正文。');
            return [lines.slice(0,prefix).join('\n'), lines.slice(prefix).join('\n')];
        } else if (s.protection === 'strong') {
            lines.push('逐项写全预设指定的可见栏目，在相应分段展开具体情节依据、角色动机和前后衔接。各段分别遵循原定要求，避免合并、用摘要替代或重复凑字。每段标签完整闭合。');
        }
    }
    return [lines.join('\n')];
}

function instructionParts(s) {
    const parts = baseInstructions(s);
    if (compositionEnabled(s) && s.footerTag && tagPattern.test(s.footerTag)) {
        return [parts[0],parts[1],compositionFooter(s.footerTag)];
    }
    return parts;
}

export function instruction(s) {
    return instructionParts(s).filter(Boolean).join('\n');
}

export function inspectHints(messages, settings) {
    const [head, tail, footer] = instructionParts(settings);
    const texts = [...presetTexts(messages)];
    const contains = hint => !!hint && texts.some(text => text.includes(hint));
    const controlSent = contains(head);
    const footerSent = !!footer && [...presetTexts(messages,true)].some(text=>text.includes(footer));
    return {hint:head || tail || footer, controlSent, footerSent,
        sent:(!head || controlSent) && (!tail || contains(tail)) && (!footer || footerSent)};
}

function addHints(original, head, tail, footer) {
    const messages = original.slice();
    const first = messages.findIndex(m => m?.role === 'system' && typeof m.content === 'string' && !/^example_(user|assistant)$/i.test(m.name));
    if (footer && ![...presetTexts(messages,true)].some(text=>text.includes(footer))) {
        tail = [tail,footer].filter(Boolean).join('\n\n');
    }
    // Keep controls at the front. Append the reminder and footer to the
    // last eligible instruction without changing chat turns or examples.
    if (tail) {
        for (let i = messages.length - 1; i >= 0; i--) {
            const m = messages[i];
            if (i === first) break;
            if (!['system','developer'].includes(m?.role) || /^example_(user|assistant)$/i.test(m.name)) continue;
            const parts = Array.isArray(m.content) ? m.content : null;
            const j = parts?.findLastIndex(p => (!p?.type || p.type === 'text') && typeof p?.text === 'string' && p.text.trim());
            const text = parts ? parts[j]?.text : m.content;
            if (typeof text !== 'string' || !text.trim()) continue;
            if (!text.includes(tail)) {
                const updated = text + '\n\n' + tail;
                const content = parts ? parts.slice() : updated;
                if (parts) content[j] = {...parts[j], text:updated};
                messages[i] = {...m, content};
            }
            tail = '';
            break;
        }
    }
    const leading = [head,tail].filter(Boolean).join('\n');
    if (leading) {
        if (first < 0) messages.unshift({role:'system', content:leading});
        else if (!messages[first].content.includes(leading)) {
            messages[first] = {...messages[first], content:messages[first].content + '\n\n' + leading};
        }
    }
    return messages;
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

// Keep explicit budgets and other thinking controls intact. An existing
// visibility preference alone is compatible with OpenRouter's effort field.
function routerConflict({reasoning = {}, ...rest}, effort) {
    return !reasoning || typeof reasoning !== 'object' || Array.isArray(reasoning) ||
        Object.keys(reasoning).some(k => k !== 'exclude' && !(k === 'effort' && reasoning.effort === effort)) ||
        'reasoning_effort' in rest || conflicts(rest);
}

// Classify only what ST is about to send. Never infer the upstream result.
export function routeOf(d, s, yaml) {
    if (s.mode === 'observe') return 'observe';
    if (s.mode === 'prompt' || s.mode === 'preset') return 'prompt';
    const effort=effortFor(d.model,s);
    if (s.nativeForward) {
        try { return nativeRoute(d,s,yaml,effort); } catch { return 'skip'; }
    }
    if (d.chat_completion_source === 'openai') {
        if (d.reasoning_effort !== effort) return 'skip';
        return d.puppy_openai?.route === 'google' ? 'google' : 'openai';
    }
    if (d.chat_completion_source === 'vertexai') {
        const sent=d.reasoning_effort==='min' ? 'minimal' : d.reasoning_effort;
        return d.puppy_neon && d.puppy_neon_low && sent===effort ? 'vertex' : 'skip';
    }
    if (d.chat_completion_source === 'openrouter') return d.reasoning_effort === effort ? 'openrouter' : 'skip';
    try {
        const body = parseBody(d.custom_include_body, yaml);
        const keys = excluded(d, yaml);
        if (body.model && body.model !== d.model) return 'skip';
        if (isOpenRouter(d)) {
            return !keys.includes('reasoning') && !d.reasoning_effort && !routerConflict(body,effort) &&
                body.reasoning?.effort === effort ? 'openrouter' : 'skip';
        }
        if (s.transport === 'google') {
            return !keys.includes('extra_body') && !d.reasoning_effort && !body.reasoning_effort &&
                body.extra_body?.google?.thinking_config?.thinking_level === effort ? 'google' : 'skip';
        }
        return !keys.includes('reasoning_effort') && body.reasoning_effort === effort && !conflicts(body) ? 'standard' : 'skip';
    } catch { return 'skip'; }
}

export function prepare(d, s, yaml, effective, vertexMenu) {
    if (!matches(d, s) || !['low', 'soft', 'prompt', 'direct', 'preset','params'].includes(s.mode)) return '';
    s=effectiveSettings(s);
    const effort=effortFor(d.model,s);
    const label=effort.toUpperCase();
    const patch = {};
    const notes = [];
    const low = s.mode !== 'prompt' && s.mode !== 'preset';
    const marker = route => ({source:d.chat_completion_source,model:d.model,route,effort});
    const vertex = d.chat_completion_source === 'vertexai';
    const router = isOpenRouter(d);
    const usage = s.usage && d.stream && !vertex && !router;
    if (router) notes.push('OpenRouter');
    if (s.nativeForward) {
        try {
            const route = nativeRoute(d,s,yaml,low ? effort : null,patch);
            if (low) notes.push(route === 'skip' ? '附加参数冲突或排除，已跳过档位' : '原生支持 · 已写入 '+label);
            else if (patch.custom_include_body) notes.push('已请求用量');
        } catch { return '附加参数解析失败，保留原请求'; }
    } else if (vertex) {
        // Keep the v1.3 marker names for servers with the original Neon patch.
        patch.puppy_neon = true;
        notes.push('Vertex AI');
        if (low) {
            patch.puppy_neon_low = true;
            patch.reasoning_effort = vertexEffort(effort,vertexMenu);
            notes.push('已请求 '+label+'，转发未确认');
        }
    } else if (d.chat_completion_source === 'openai') {
        // Native OpenAI ignores custom YAML and can filter effort by model.
        notes.push('OpenAI');
        if (low) {
            patch.reasoning_effort = effort;
            patch.puppy_openai = marker(s.openaiTransport==='google' ? 'google' : 'openai');
            if (s.openaiTransport==='google') notes.push('谷歌模式');
            notes.push('已请求 '+label+'，转发未确认');
        }
    } else if (d.chat_completion_source === 'openrouter') {
        // ST maps this field to reasoning.effort and include_reasoning to
        // reasoning.exclude. Leave the latter and provider routing to ST.
        if (low) {
            patch.reasoning_effort = effort;
            notes.push('已请求 '+label);
        }
    } else if (low || usage) {
        try {
            const body = parseBody(d.custom_include_body, yaml);
            if (body.model && body.model !== d.model) return '附加请求体覆盖模型，已跳过';
            const keys = excluded(d, yaml);
            let injected = false;
            if (low) {
                if (router) {
                    if (keys.includes('reasoning')) notes.push('排除列表阻止了 OpenRouter 参数');
                    else if (routerConflict(body,effort)) notes.push('已有思考配置，跳过注入');
                    else {
                        body.reasoning = {...body.reasoning, effort};
                        injected = true;
                        notes.push('已请求 '+label);
                    }
                } else if (conflicts(body) || ('reasoning_effort' in body && body.reasoning_effort !== effort)) notes.push('已有思考配置，跳过注入');
                else if (s.transport === 'google') {
                    const extra = body.extra_body ?? {};
                    const google = extra.google ?? {};
                    if (keys.includes('extra_body')) notes.push('排除列表阻止了 Google 参数');
                    else if ('reasoning_effort' in body || [extra,google].some(x => typeof x !== 'object' || Array.isArray(x))) {
                        notes.push('附加参数冲突，跳过 Google 注入');
                    } else {
                        const config = {thinking_level:effort};
                        if (s.mode!=='params') config.include_thoughts=false;
                        body.extra_body = {...extra, google: {...google, thinking_config: config}};
                        injected = true;
                        notes.push('谷歌模式 · 已请求 '+label+(s.mode==='params'?'':' · 不请求推理摘要'));
                    }
                } else if (keys.includes('reasoning_effort')) notes.push('排除列表阻止了 '+label);
                else {
                    patch.reasoning_effort = body.reasoning_effort = effort;
                    injected = true;
                    notes.push('已请求 '+label);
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
                if (injected && !router) {
                    patch.puppy_openai = marker(s.transport);
                    notes.push('转发未确认');
                }
                // Only remove the competing ST field on the outbound copy after serialization succeeds.
                if (injected && (router || s.transport === 'google')) delete d.reasoning_effort;
            }
        } catch {
            return '自定义请求体解析失败，保留原请求';
        }
    }
    const plan = s.mode==='params' ? s : effective ?? withPresetMinimum(s, d.messages, d.type);
    const [head,tail,footer] = instructionParts(plan);
    if (plan.footerSkip) notes.push('已跳过思维链锁（'+plan.footerSkip+'）');
    if ((head || tail || footer) && Array.isArray(d.messages)) {
        patch.messages = addHints(d.messages,head,tail,footer);
        if (footer) notes.push('内置思维链锁 <'+plan.footerTag+'>');
        if (s.mode === 'direct') notes.push('直接创作');
        if (['soft','prompt'].includes(s.mode)) notes.push('软目标 ' + s.budget);
        if (s.preserve && s.protection !== 'check') notes.push(s.protection === 'full' ? '完整保护' : s.protection === 'strong' ? '加强保护' : '标准保护');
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
    const details = Array.isArray(msg?.reasoning_details) ? msg.reasoning_details.filter(d =>
        (d?.type === 'reasoning.text' && typeof d.text === 'string' && d.text) ||
        (d?.type === 'reasoning.summary' && typeof d.summary === 'string' && d.summary)) : [];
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
                if (r.matchedTag && name === '/' + r.matchedTag.toLowerCase() && r.chars != null && !r.closed) {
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
                    if (r.chars != null && !r.closed) r.malformed = true;
                    else r.sections = (r.sections || 0) + 1;
                    r.matchedTag = selected;
                    r.chars ??= 0;
                    // A subsequent block of the same name continues the count.
                    // Text between blocks is never counted as part of either.
                    delete r.closed;
                    delete r.afterPreset;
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

// Count visible text incrementally, including markup split across stream frames.
export function countOutput(r, text, done = false) {
    const value = (r.partialTag || '') + text;
    const tail = done ? null : value.match(/<\/?(?:[\p{L}_][^<>\n]{0,220})?$/u);
    r.partialTag = tail?.[0] || '';
    const plain = value.slice(0, value.length - r.partialTag.length).replace(/<\/?[\p{L}_][^<>\n]{0,220}>/gu, '');
    r.outputChars += plain.match(/[\p{L}\p{N}]/gu)?.length || 0;
}

export function collect(data, r, elapsed) {
    readRoute(r.modelRoute, data);
    collectUsage(data, r);
    const choice = data?.choices?.[0];
    const delta = choice?.delta;
    const candidate = data?.candidates?.[0];
    const parts = Array.isArray(candidate?.content?.parts) ? candidate.content.parts : [];
    collectFragments(r, delta ?? choice?.message, parts, elapsed);
    const content = delta?.content ?? choice?.message?.content ?? choice?.text ??
        parts.filter(part => !part.thought).map(part => part.text || '').join('');
    if (r.words > 0 || r.protect || r.watch) countPreset(r, content);
    if (r.outputChars != null && typeof content === 'string' && content) countOutput(r, content);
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
    const elapsed = now;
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
    const span = elapsed-(r.first ?? r.localAt);
    const chars = r.outputChars || 0;
    const metrics = {elapsed:shortTime(elapsed,true),first:'首'+(local?'≈':'')+first,
        chars:(chars>=10000 ? (chars/10000).toFixed(1)+'万' : chars)+'字',tokens:output.replace(' T','T'),
        speed:span>=1 && chars && r.stream ? Math.round(chars/span)+'字/s' : '—字/s'};
    return {label, time: shortTime(now, true), key, detail, tone,metrics};
}

export function compare(r, done) {
    if (r.thoughts == null) {
        if (fragmentEstimate(r) != null) return '仅估算回传片段';
        if (!done) return '等待用量回传';
        if (r.statsLost) return '未读取到思考用量';
        if (r.failure || r.error) return '统计不可用';
        if (r.total != null || r.candidates != null) return '未返回思考分项';
        return r.stream && !r.vertex && !r.openrouter && !r.openai && !['observe','params'].includes(r.mode) && !r.requested ? '未返回，可开启下方流式用量' : '接口未返回思考用量';
    }
    if (!done) return '接口已回传用量';
    if (r.resumeState || r.failure || r.error || r.statsLost || r.unconfirmed || r.finish === 'length' || r.finish === 'content_filter') return '仅为已回传用量';
    if (r.target == null) return '未设软目标';
    const difference = r.thoughts - r.target;
    if (difference === 0) return '恰好达到目标';
    return difference > 0 ? '超出 ' + difference + ' tokens' : '低于目标 ' + (-difference) + ' tokens';
}
