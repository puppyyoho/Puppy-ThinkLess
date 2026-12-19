import { blank, combine, dayKey, identity, intervals } from './journal.js?v=2.8.0-beta.1';
import { countOutput } from './core.js?v=2.8.0-beta.1';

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

export async function readArchive(ctx,signal,path,body) {
    signal.throwIfAborted();
    const response = await fetch('/api/'+path,{method:'POST',headers:ctx.getRequestHeaders(),
        body:JSON.stringify(body),signal,mode:'same-origin',redirect:'error'});
    if (!response.ok) throw Error('read');
    const data = await response.json();
    if (path === 'chats/group/info' && data?.file_name) return data;
    if (!Array.isArray(data)) {
        if (path === 'characters/chats' && data?.error === true) return [];
        throw Error('format');
    }
    return data;
}

// Only numeric measurements and opaque identifiers may enter the sync index.
export function fileFacts() {
    const points = [];
    let invalid = 0, first = true;
    function add(m) {
        if (!m || m.is_system || typeof m.is_user !== 'boolean' || typeof m.mes !== 'string' || !m.mes.trim()) return;
        const start = timestamp(m.gen_started), end = timestamp(m.gen_finished);
        const greeting = first && !m.is_user && !Number.isFinite(start) && !Number.isFinite(end);
        first = false;
        if (greeting) return;
        let at = timestamp(m.send_date);
        if (!Number.isFinite(at)) at = Number.isFinite(end) ? end : start;
        if (!Number.isFinite(at) || at <= 0) { invalid++; points.push(null); return; }
        const key = identity(false,m.mes);
        if (m.is_user) { points.push([at,key,1]); return; }
        const counter = {outputChars:0};
        countOutput(counter,m.mes,true);
        const extra = m.extra || {};
        const u = extra.usage;
        const thoughts = u?.completion_tokens_details?.reasoning_tokens ?? u?.output_tokens_details?.reasoning_tokens
            ?? extra.usageMetadata?.thoughtsTokenCount ?? extra.reasoning_tokens;
        const tokens = u?.completion_tokens ?? u?.output_tokens ?? extra.usageMetadata?.candidatesTokenCount;
        const safe = n => Number.isSafeInteger(n) && n>=0 ? n : null;
        points.push([at,key,0,counter.outputChars,safe(start),safe(end),safe(thoughts),safe(tokens)]);
    }
    return {add, result:()=>({points,invalid})};
}

export function collector(id, cutoff, {gap:minutes=15,reading=0,liveSince=cutoff}={}) {
    const gap = minutes*60000;
    const days = new Map(), seen = new Set(), spans = [];
    let invalid = 0, duplicates = 0;
    function entry(day) {
        if (!days.has(day)) days.set(day,{...blank(id,day),historical:true,genMs:0,genCount:0,thoughtTokens:0,thoughtSamples:0});
        return days.get(day);
    }
    function addFile(messages) {
        const facts = fileFacts();
        for (const m of messages) facts.add(m);
        addFacts(facts.result());
    }
    function addFacts(file) {
        invalid += file.invalid;
        let previous;
        for (const point of file.points) {
            if (!point || point[0]>=cutoff) { previous = undefined; continue; }
            const [at,hash,user,chars,start,end,thoughts,tokens] = point;
            const generated = !user && start > 0 && end >= start && end-start <= 6*3600000 && end < cutoff;
            const begin = generated ? Math.min(at,start) : at;
            const finish = generated ? Math.max(at,end) : at;
            if (previous && begin > previous && begin-previous <= gap) spans.push([previous,begin]);
            if (generated && end > start) spans.push([start,end]);
            previous = finish;
            const key = at+'|'+user+'|'+hash;
            if (seen.has(key)) { duplicates++; continue; }
            seen.add(key);
            const day = entry(dayKey(new Date(at)));
            if (user) { day.sent++; continue; }
            day.replies++;
            day.chars += chars;
            if (reading && chars >= 500 && finish < cutoff) {
                spans.push([finish,Math.min(cutoff,finish+Math.min(600000,Math.round(chars*60000/reading)))]);
            }
            if (generated) { day.genMs += end-start; day.genCount++; }
            if (thoughts != null) { day.thoughtTokens += thoughts; day.thoughtSamples++; }
            if (tokens != null) { day.tokens += tokens; day.measured++; }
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
            for (const row of intervals(id,from,Math.min(to,liveSince),from)) {
                row.past = row.live;
                delete row.live;
                combine(entry(row.day),row);
            }
        }
        return {rows:[...days.values()],invalid,duplicates};
    }
    return {addFile,addFacts,finish};
}

export async function scanHistory(ctx, list, signal, progress, clock) {
    const cutoff = Date.now()+1;
    const rows = [];
    const info = {files:0,failed:0,invalid:0,duplicates:0,empty:0};
    for (const [i,person] of list.entries()) {
        const label = (i+1)+' / '+list.length+' · '+person.name;
        signal.throwIfAborted();
        progress(label);
        const gather = collector(person.id,cutoff,clock);
        try {
            const avatar_url = person.avatar;
            const files = person.group ? person.files : (await readArchive(ctx,signal,'characters/chats',{avatar_url,simple:true}))
                .map(f=>f.file_id || f.file_name?.replace(/\.jsonl$/i,''));
            if (!files.length) info.empty++;
            for (const [j,file] of [...new Set(files)].entries()) {
                if (!file) throw Error('file');
                progress(label+' · 档案 '+(j+1)+' / '+files.length);
                const messages = person.group ? await readArchive(ctx,signal,'chats/group/get',{id:file}) : await readArchive(ctx,signal,'chats/get',{avatar_url,file_name:file});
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
