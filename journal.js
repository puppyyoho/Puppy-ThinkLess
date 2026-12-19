// Calendar and numeric aggregates. Identifiers, never message text or avatar URLs, go to IndexedDB.
export function identity(group, value) {
    let a = 0x811c9dc5, b = 0x9e3779b9;
    for (const c of String(value)) {
        a = Math.imul(a ^ c.codePointAt(0),16777619);
        b = Math.imul(b ^ c.codePointAt(0),0x5bd1e995);
    }
    return (group ? 'g' : 'c') + (a>>>0).toString(36) + '-' + (b>>>0).toString(36);
}

export function owner(ctx) {
    if (ctx.groupId != null && ctx.groupId !== '') return identity(true,ctx.groupId);
    const avatar = ctx.characters?.[ctx.characterId]?.avatar;
    return avatar ? identity(false,avatar) : null;
}

const pad = n => String(n).padStart(2,'0');
export const dayKey = date => date.getFullYear()+'-'+pad(date.getMonth()+1)+'-'+pad(date.getDate());
export function period(mode, date, shift = 0) {
    const start = new Date(date.getFullYear(),date.getMonth(),date.getDate());
    if (mode === 'year') start.setFullYear(start.getFullYear()+shift,0,1);
    else if (mode === 'month') start.setMonth(start.getMonth()+shift,1);
    else if (mode === 'week') start.setDate(start.getDate()-(start.getDay()+6)%7 + shift*7);
    else start.setDate(start.getDate()+shift);
    const end = new Date(start);
    if (mode === 'year') end.setFullYear(end.getFullYear()+1);
    else if (mode === 'month') end.setMonth(end.getMonth()+1);
    else end.setDate(end.getDate()+(mode === 'week' ? 7 : 1));
    const days = [];
    for (const day = new Date(start); day < end; day.setDate(day.getDate()+1)) days.push(dayKey(day));
    return {start,end,days};
}

const sums = ['ms','sent','replies','chars','wait','samples','tokens','measured','requests','complete'];
export function blank(id, day) {
    return {id,day,hours:Array(24).fill(0),longest:0,...Object.fromEntries(sums.map(k=>[k,0]))};
}

// Store elapsed intervals only. Each tuple is [local hour, start ms, end ms].
function union(parts) {
    const out = [];
    for (const [hour,a,b] of parts.slice().sort((x,y)=>x[1]-y[1])) {
        const last = out.at(-1);
        if (last && hour === last[0] && a <= last[2]) last[2] = Math.max(last[2],b);
        else out.push([hour,a,b]);
    }
    return out;
}
export function breakdown(row) {
    const live = row.live?.reduce((n,[,a,b])=>n+b-a,0) || 0;
    if (row.mixed && !row.live && !row.past) return [0,0,row.ms];
    return row.historical ? [live,row.ms-live,0] : [row.ms,0,0];
}
function rebuild(row) {
    row.hours = Array(24).fill(0);
    row.ms = row.longest = 0;
    let start, end;
    for (const [hour,a,b] of union([...(row.live || []),...(row.past || [])])) {
        if (a !== end) start = a;
        row.ms += b-a;
        row.hours[hour] += b-a;
        row.longest = Math.max(row.longest,b-start);
        end = b;
    }
}
function mergeTiming(target,row) {
    const legacy = r => r.ms && !r.live && !r.past;
    if (legacy(target) || legacy(row)) {
        delete target.live;
        delete target.past;
        return false;
    }
    for (const k of ['live','past']) {
        if (row[k]) target[k] = union([...(target[k] || []),...row[k]]);
    }
    return !!(row.live || row.past);
}

export function timingPrefs(namespace) {
    const key = 'puppy.clock.'+namespace;
    let saved;
    try { saved = JSON.parse(localStorage.getItem(key)); } catch {}
    const value = {idle:5,gap:15,reading:0};
    for (const k of Object.keys(value)) {
        if (Number.isInteger(saved?.[k]) && saved[k] >= (k==='reading'?0:1) && saved[k] <= (k==='reading'?3000:60)) value[k] = saved[k];
    }
    value.mode = saved?.mode === 'active' ? 'active' : 'stay';
    if (Number.isSafeInteger(saved?.liveSince) && saved.liveSince > 0) value.liveSince = saved.liveSince;
    function save(next = value) {
        localStorage.setItem(key,JSON.stringify(next));
        Object.assign(value,next);
    }
    return {key,value,save};
}

export function combine(target, row) {
    const precise = target.day && mergeTiming(target,row);
    for (const key of ['neon','carbon','other']) if (row[key]) target[key] = (target[key] || 0)+row[key];
    if (row.mixed) target.mixed = true;
    for (const k of sums) target[k] += row[k] || 0;
    if (row.historical === true) {
        target.historical = true;
        for (const k of ['genMs','genCount','thoughtTokens','thoughtSamples']) target[k] = (target[k] || 0) + (row[k] || 0);
    }
    target.longest = Math.max(target.longest,row.longest || 0);
    row.hours?.forEach((n,i) => target.hours[i] += n);
    if (precise) rebuild(target);
    return target;
}

// Older builds kept hourly totals only. Where intervals may overlap, retain
// the larger measurement per hour; never add the same day to itself.
export function reconcile(existing, archive) {
    if (!existing || (existing.historical && !existing.mixed)) return archive;
    const out = {...existing};
    const precise = (!existing.ms || existing.live || existing.past) && (!archive.ms || archive.past);
    if (precise) {
        out.past = archive.past || [];
        rebuild(out);
    } else {
        delete out.past;
        delete out.live;
        out.hours = existing.hours.map((n,i)=>Math.max(n,archive.hours[i]));
        out.ms = out.hours.reduce((a,b)=>a+b,0);
    }
    for (const k of ['sent','replies','chars','tokens','measured',...(precise ? [] : ['longest'])]) {
        out[k] = Math.max(existing[k],archive[k]);
    }
    const fields = ['genMs','genCount','thoughtTokens','thoughtSamples'];
    for (const k of fields) out[k] = Math.max(existing[k] || 0,archive[k] || 0);
    if ((!precise || JSON.stringify(out.past) === JSON.stringify(existing.past || [])) && ![...sums,'longest',...fields].some(k=>out[k] > (existing[k] || 0))) return null;
    out.mixed = out.historical = true;
    return out;
}

export function stats(rows, range, id = null) {
    const all = blank(), people = new Map(), byDay = new Map();
    for (const row of rows) {
        if ((id && row.id !== id) || row.day < range.days[0] || row.day > range.days.at(-1)) continue;
        combine(all,row);
        if (!people.has(row.id)) people.set(row.id,blank(row.id));
        combine(people.get(row.id),row);
        byDay.set(row.day,(byDay.get(row.day)||0)+row.ms);
    }
    const ranking = [...people.values()].sort((a,b)=>b.ms-a.ms || b.replies-a.replies);
    return {...all,ranking,byDay};
}

export function intervals(id, from, until, sessionStart) {
    const rows = [];
    while (from < until) {
        const at = new Date(from);
        const day = dayKey(at);
        const next = new Date(from);
        next.setHours(next.getHours()+1,0,0,0);
        const end = Math.min(until,+next);
        const row = blank(id,day);
        row.live = [[at.getHours(),from,end]];
        row.ms = row.hours[at.getHours()] = end-from;
        row.longest = end-Math.max(sessionStart,at.setHours(0,0,0,0));
        rows.push(row);
        from = end;
    }
    return rows;
}

export function validateBackup(input) {
    if (input?.format !== 'puppy-journal-1' || !Array.isArray(input.rows) || !input.rows.length || input.rows.length > 50000) throw Error();
    const seen = new Set();
    const valid = n => Number.isSafeInteger(n) && n >= 0 && n <= 1e11;
    return input.rows.map(r => {
        if (typeof r.id !== 'string' || !/^[cg][a-z0-9]{1,7}-[a-z0-9]{1,7}$/.test(r.id) ||
            typeof r.day !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(r.day) || dayKey(new Date(r.day+'T12:00:00')) !== r.day ||
            seen.has(r.day+r.id) || ![...sums,'longest'].every(k=>valid(r[k])) ||
            !Array.isArray(r.hours) || r.hours.length !== 24 || !r.hours.every(valid) ||
            r.ms !== r.hours.reduce((a,b)=>a+b,0) || r.ms > 26*3600000 || r.longest > r.ms ||
            (r.mixed != null && (r.mixed !== true || r.historical !== true)) ||
            r.complete > r.requests || r.measured > (r.historical === true ? r.replies+(r.mixed ? r.requests : 0) : r.requests) || r.samples > r.requests ||
            (r.historical === true && (!['genMs','genCount','thoughtTokens','thoughtSamples'].every(k=>valid(r[k])) ||
              r.genCount > r.replies || r.thoughtSamples > r.replies))) throw Error();
        for (const k of ['neon','carbon','other']) if (r[k] !== undefined && !valid(r[k])) throw Error();
        if ((r.neon||0)+(r.carbon||0)+(r.other||0)>r.requests) throw Error();
        if (r.live !== undefined || r.past !== undefined) {
            const midnight = Date.parse(r.day);
            for (const k of ['live','past']) {
                if (r[k] === undefined) continue;
                if (!Array.isArray(r[k]) || r[k].length > 20000 || !r[k].every(p=>Array.isArray(p) && p.length===3 &&
                    p.every(Number.isSafeInteger) && p[0]>=0 && p[0]<24 && p[1]>=midnight-15*3600000 &&
                    p[2]>p[1] && p[2]<=midnight+38*3600000 && p[2]-p[1]<=7200000)) throw Error();
            }
            const copy = {...r};
            rebuild(copy);
            if (copy.ms !== r.ms || copy.hours.some((n,i)=>n!==r.hours[i])) throw Error();
        }
        seen.add(r.day+r.id);
        return combine(blank(r.id,r.day),r);
    });
}

export function openJournal(namespace) {
    const ready = new Promise((resolve,reject) => {
        const request = indexedDB.open('puppy-journal-beta-'+namespace,1);
        request.onupgradeneeded = () => request.result.createObjectStore('days',{keyPath:['day','id']});
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result);
    });
    ready.catch(()=>{});
    async function transact(write, operation) {
        const db = await ready;
        return new Promise((resolve,reject) => {
            const tx = db.transaction('days',write ? 'readwrite' : 'readonly');
            tx.onabort = () => reject(tx.error);
            const result = operation(tx.objectStore('days'));
            tx.oncomplete = () => resolve(result?.result);
        });
    }
    function add(store,row) {
        const read = store.get([row.day,row.id]);
        read.onsuccess = () => {
            const current = read.result;
            const mixed = current && !!current.historical !== !!row.historical;
            const next = combine(current || blank(row.id,row.day),row);
            if (mixed) next.mixed = true;
            store.put(next);
        };
    }
    return {
        read(from,to) {
            return transact(false, store => store.getAll(from ? IDBKeyRange.bound([from],[to,[]]) : undefined));
        },
        append(row) { return transact(true,store => add(store,row)); },
        // Check for live data in the same transaction as the writes, including other tabs.
        async backfill(rows,signal) {
            const saved = [];
            await transact(true,store=>{
                const tx = store.transaction;
                const abort = () => tx.abort();
                signal?.throwIfAborted();
                signal?.addEventListener('abort',abort,{once:true});
                const cleanup = () => signal?.removeEventListener('abort',abort);
                tx.addEventListener('complete',cleanup);
                tx.addEventListener('abort',cleanup);
                for (const row of rows) {
                    const read = store.get([row.day,row.id]);
                    read.onsuccess = () => {
                        const merged = reconcile(read.result,row);
                        if (!merged) return;
                        store.put(merged);
                        saved.push(merged);
                    };
                }
            });
            return saved;
        },
        replace(rows) {
            return transact(true,store => {
                store.clear();
                for (const row of rows) store.put(row);
            });
        },
        change(id, renameTo) {
            return transact(true,store => {
                if (!id) return store.clear();
                const scan = store.openCursor();
                scan.onsuccess = () => {
                    const cursor = scan.result;
                    if (!cursor) return;
                    if (cursor.value.id === id) {
                        if (renameTo) add(store,{...cursor.value,id:renameTo});
                        cursor.delete();
                    }
                    cursor.continue();
                };
            });
        },
    };
}
