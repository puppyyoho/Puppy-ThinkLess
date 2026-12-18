import { blank, combine, dayKey, identity, intervals } from './journal.js?v=2.5.0-beta.2';
import { countOutput } from './core.js?v=2.5.0-beta.2';

const gap = 15*60000;
export function timestamp(value) {
    if (typeof value !== 'string' && typeof value !== 'number') return NaN;
    const text = String(value).trim();
    if (/^\d{10,13}$/.test(text)) return Number(text)*(text.length===10 ? 1000 : 1);
    const old = text.match(/^(\d{4})-(\d\d?)-(\d\d?)\s*@(\d\d?)h\s*(\d\d?)m\s*(\d\d?)s(?:\s*(\d{1,3})ms)?$/);
    if (old) {
        const [,y,m,d,h,min,s,ms=0] = old.map(Number);
        const parsed = Date.UTC(y,m-1,d,h,min,s,ms||0);
        return new Date(parsed).getUTCDate() === d && m>=1 && m<=12 && h<24 && min<60 && s<60 ? parsed : NaN;
    }
    if (/^[a-z]+ \d{1,2}, \d{4} \d{1,2}:\d{2}(am|pm)$/i.test(text)) return Date.parse(text.replace(/(am|pm)$/i,' $1'));
    if (!/^\d{4}-\d\d-\d\d(?:[ T]|$)/.test(text)) return NaN;
    const date = new Date(text.slice(0,10)+'T12:00:00');
    return dayKey(date) === text.slice(0,10) ? Date.parse(text) : NaN;
}

export function sources(ctx) {
    const list = new Map();
    for (const c of ctx.characters || []) {
        if (!c?.avatar) continue;
        const id = identity(false,c.avatar);
        list.set(id,{id,name:c.name || '未命名角色',avatar:c.avatar});
    }
    for (const g of ctx.groups || []) {
        if (g?.id == null) continue;
        const id = identity(true,g.id);
        const files = new Set([...(Array.isArray(g.chats) ? g.chats : []),g.chat_id].filter(Boolean));
        list.set(id,{id,name:g.name || '未命名群聊',group:true,files:[...files]});
    }
    return [...list.values()];
}

// Each scan has its own temporary fingerprints. Only daily aggregates leave this collector.
export function collector(id, cutoff) {
    const days = new Map(), seen = new Set(), spans = [];
    let invalid = 0, duplicates = 0;
    function entry(day) {
        if (!days.has(day)) days.set(day,{...blank(id,day),historical:true,genMs:0,genCount:0,thoughtTokens:0,thoughtSamples:0});
        return days.get(day);
    }
    function addFile(messages) {
        let previous, first = true;
        for (const m of messages) {
            if (!m || m.is_system || typeof m.is_user !== 'boolean' || typeof m.mes !== 'string' || !m.mes.trim()) continue;
            const start = timestamp(m.gen_started), end = timestamp(m.gen_finished);
            const greeting = first && !m.is_user && !Number.isFinite(start) && !Number.isFinite(end);
            first = false;
            if (greeting) continue;
            let at = timestamp(m.send_date);
            if (!Number.isFinite(at)) at = Number.isFinite(end) ? end : start;
            if (!Number.isFinite(at) || at <= 0) { invalid++; previous = undefined; continue; }
            if (at >= cutoff) { previous = undefined; continue; }
            const generated = !m.is_user && start > 0 && end >= start && end-start <= 6*3600000 && end < cutoff;
            const begin = generated ? Math.min(at,start) : at;
            const finish = generated ? Math.max(at,end) : at;
            // Join nearby turns only within one chat, then union overlapping branches.
            if (previous && begin > previous && begin-previous <= gap) spans.push([previous,begin]);
            if (generated && end > start) spans.push([start,end]);
            previous = finish;
            const key = at+'|'+Number(m.is_user)+'|'+identity(false,m.mes);
            if (seen.has(key)) { duplicates++; continue; }
            seen.add(key);
            const day = entry(dayKey(new Date(at)));
            if (m.is_user) { day.sent++; continue; }
            day.replies++;
            const counter = {outputChars:0};
            countOutput(counter,m.mes,true);
            day.chars += counter.outputChars;
            if (generated) { day.genMs += end-start; day.genCount++; }
            const extra = m.extra || {};
            const u = extra.usage;
            const thoughts = u?.completion_tokens_details?.reasoning_tokens ?? u?.output_tokens_details?.reasoning_tokens
                ?? extra.usageMetadata?.thoughtsTokenCount ?? extra.reasoning_tokens;
            const tokens = u?.completion_tokens ?? u?.output_tokens ?? extra.usageMetadata?.candidatesTokenCount;
            if (Number.isSafeInteger(thoughts) && thoughts >= 0) { day.thoughtTokens += thoughts; day.thoughtSamples++; }
            if (Number.isSafeInteger(tokens) && tokens >= 0) { day.tokens += tokens; day.measured++; }
        }
    }
    function finish() {
        const merged = [];
        for (const pair of spans.sort((a,b)=>a[0]-b[0])) {
            const last = merged.at(-1);
            if (last && pair[0] <= last[1]) last[1] = Math.max(last[1],pair[1]);
            else merged.push(pair);
        }
        for (const [from,to] of merged) {
            for (const row of intervals(id,from,to,from)) combine(entry(row.day),row);
        }
        return {rows:[...days.values()],invalid,duplicates};
    }
    return {addFile,finish};
}

export async function scanHistory(ctx, list, signal, progress) {
    const cutoff = new Date().setHours(0,0,0,0);
    const rows = [];
    const info = {files:0,failed:0,invalid:0,duplicates:0,empty:0};
    async function read(path,body) {
        signal.throwIfAborted();
        const response = await fetch('/api/'+path,{method:'POST',headers:ctx.getRequestHeaders(),
            body:JSON.stringify(body),signal,mode:'same-origin',redirect:'error'});
        if (!response.ok) throw Error('read');
        const data = await response.json();
        if (!Array.isArray(data)) {
            if (path === 'characters/chats' && data?.error === true) return [];
            throw Error('format');
        }
        return data;
    }
    for (const [i,person] of list.entries()) {
        const label = (i+1)+' / '+list.length+' · '+person.name;
        signal.throwIfAborted();
        progress(label);
        const gather = collector(person.id,cutoff);
        try {
            const avatar_url = person.avatar;
            const files = person.group ? person.files : (await read('characters/chats',{avatar_url,simple:true}))
                .map(f=>f.file_id || f.file_name?.replace(/\.jsonl$/i,''));
            if (!files.length) info.empty++;
            for (const [j,file] of [...new Set(files)].entries()) {
                if (!file) throw Error('file');
                progress(label+' · 档案 '+(j+1)+' / '+files.length);
                const messages = person.group ? await read('chats/group/get',{id:file}) : await read('chats/get',{avatar_url,file_name:file});
                signal.throwIfAborted();
                if (!messages.length) throw Error('missing archive');
                gather.addFile(messages);
                info.files++;
                await new Promise(resolve=>setTimeout(resolve,0));
            }
            const result = gather.finish();
            info.invalid += result.invalid;
            info.duplicates += result.duplicates;
            rows.push(...result.rows);
        } catch {
            signal.throwIfAborted();
            // A partial archive must not replace a previous complete scan.
            info.failed++;
        }
    }
    signal.throwIfAborted();
    return {rows,info};
}

export function milestones(rows,id) {
    const dates = new Set();
    let messages = 0, chars = 0;
    for (const r of rows) {
        if (r.id !== id || !(r.sent+r.replies)) continue;
        dates.add(r.day);
        messages += r.sent+r.replies;
        chars += r.chars;
    }
    if (!dates.size) return;
    const sorted = [...dates].sort();
    let prev, count = 0, streak = 0;
    for (const key of sorted) {
        const current = Date.parse(key);
        count = current-prev === 86400000 ? count+1 : 1;
        streak = Math.max(count,streak);
        prev = current;
    }
    return {first:sorted[0],days:dates.size,streak,messages,chars};
}
