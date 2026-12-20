import { collector, fileFacts, readArchive, sources } from './backfill.js?v=2.8.0-beta.4';
import { identity, owner, dayKey } from './journal.js?v=2.8.0-beta.4';

// This separate index is local to one browser. It never enters backups or ST settings.
function openIndex(name) {
    const ready = new Promise((resolve,reject)=>{
        const req = indexedDB.open(name,1);
        req.onupgradeneeded = () => req.result.createObjectStore('files');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => resolve(req.result);
    });
    ready.catch(()=>{});
    async function access(write,fn) {
        const db = await ready;
        return new Promise((resolve,reject)=>{
            const tx = db.transaction('files',write ? 'readwrite' : 'readonly');
            const result = fn(tx.objectStore('files'));
            tx.oncomplete = () => resolve(result.result);
            tx.onabort = () => reject(tx.error);
        });
    }
    return {
        get:key=>access(false,s=>s.get(key)),
        put:(key,value)=>access(true,s=>s.put(value,key)),
        remove:key=>access(true,s=>s.delete(key)),
        clear:()=>access(true,s=>s.clear()),
    };
}

const rest = ms => new Promise(resolve=>setTimeout(resolve,ms));
function describe(person,file,meta) {
    if (!file) throw Error('archive');
    const key = person.id+':'+identity(false,file);
    const valid = meta?.last_mes != null && meta.chat_items != null && meta.file_size != null;
    const stamp = valid ? identity(false,JSON.stringify([meta.last_mes,meta.chat_items,meta.file_size,meta.mes])) : null;
    return {file,key,stamp};
}

async function manifest(ctx,person,signal) {
    const files = new Map();
    if (person.group) {
        for (const file of person.files) {
            const meta = await readArchive(ctx,signal,'chats/group/info',{id:file});
            files.set(file,describe(person,file,meta));
            await rest(25);
        }
    } else {
        const list = await readArchive(ctx,signal,'characters/chats',{avatar_url:person.avatar});
        for (const meta of list) {
            const file = meta.file_id || meta.file_name?.replace(/\.jsonl$/i,'');
            files.set(file,describe(person,file,meta));
        }
    }
    return [...files.values()].sort((a,b)=>a.key.localeCompare(b.key));
}

// Checkpoint individual files. Rebuild a changed character with all sibling files
// so that shared branch messages and overlapping time ranges are counted once.
export async function syncPerson(ctx,person,signal,index,save,progress,now = new Date(),clock = {}) {
    const files = await manifest(ctx,person,signal);
    signal.throwIfAborted();
    if (!files.length) return 0;
    const marker = person.id+':complete';
    const prev = await index.get(marker);
    signal.throwIfAborted();
    const digest = identity(false,JSON.stringify([clock.gap,clock.reading,clock.liveSince,files.map(f=>[f.key,f.stamp])]));
    const cutoff = +now+1;
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    // Rebuild beta.3's midnight-only summaries from existing checkpoints once.
    if (files.every(f=>f.stamp) && prev?.version === 2 && prev.digest === digest &&
        prev.zone === zone && prev.cutoff <= cutoff && (!prev.next || prev.next >= cutoff)) return 0;
    // Invalidate before updating checkpoints. An interrupted edit might later be reverted.
    await index.remove(marker);
    const gather = collector(person.id,cutoff,clock);
    let next = Infinity;
    for (const [i,{file,key,stamp}] of files.entries()) {
        signal.throwIfAborted();
        progress(i+1,files.length);
        let record = stamp && await index.get(key);
        if (!stamp || record?.stamp !== stamp) {
            const messages = person.group ? await readArchive(ctx,signal,'chats/group/get',{id:file})
                : await readArchive(ctx,signal,'chats/get',{avatar_url:person.avatar,file_name:file});
            if (!messages.length) throw Error('missing archive');
            const builder = fileFacts();
            let slice = performance.now();
            for (const m of messages) {
                if (performance.now()-slice > 12) { await rest(8); slice=performance.now(); }
                signal.throwIfAborted();
                builder.add(m);
            }
            record = {stamp,...builder.result()};
            signal.throwIfAborted();
            if (stamp) await index.put(key,record);
        }
        signal.throwIfAborted();
        for (const p of record.points) {
            if (!p) continue;
            if (p[0] >= cutoff) next = Math.min(next,p[0]);
            if (clock.reading && (!clock.liveSince || cutoff < clock.liveSince) &&
                p[3]>=500 && Math.max(p[0],p[5])+600000>cutoff) next=Math.min(next,cutoff);
            if (p[5] >= cutoff) next = Math.min(next,p[5]);
        }
        gather.addFacts(record);
        await rest(stamp ? 15 : 50);
    }
    signal.throwIfAborted();
    const {rows} = gather.finish();
    const saved = rows.length ? await save(rows,signal) : [];
    signal.throwIfAborted();
    const keys = new Set(files.map(f=>f.key));
    for (const old of prev?.keys || []) if (!keys.has(old)) await index.remove(old);
    signal.throwIfAborted();
    await index.put(marker,{version:2,digest,cutoff,zone,next,keys:[...keys]});
    return saved.length;
}

export function mountSync(context,activity,namespace,notify) {
    const key = 'puppyThinkLess.beta.auto.'+namespace;
    const ctx = context();
    const on = (name,fn)=>{ if (ctx.eventTypes[name]) ctx.eventSource.on(ctx.eventTypes[name],fn); };
    let pref;
    try { pref = localStorage.getItem(key); } catch {}
    let enabled = pref === 'on', prompted = !!pref;
    let status = '', timer, running, generating = false, manual = false, index, watchdog;
    let pending = [], done = 0, failed = 0, updated = 0, batch = false;
    let day = dayKey(new Date());
    function publish(message,refresh=false) {
        status = message;
        notify(message,refresh);
    }
    function pause() {
        clearTimeout(timer);
        running?.abort();
    }
    function schedule(delay=500) {
        clearTimeout(timer);
        if (!enabled) return;
        if (!running && !pending.length && activity.enabled) {
            if (batch) {
                batch = false;
                publish('同步完成 · 更新 '+updated+' 条日记录'+(failed ? ' · '+failed+' 个未完成' : ''),true);
            }
            return;
        }
        if (!activity.enabled || generating || document.hidden || manual) {
            running?.abort();
            publish(!activity.enabled ? '记录已暂停' : generating ? '生成中 · 同步已暂停' : manual ? '手动扫描优先' : '页面返回前台后继续');
            return;
        }
        if (running) return;
        timer = setTimeout(run,delay);
    }
    function queue(items,priority) {
        if (!enabled || !items.length) return;
        if (!batch) { done=failed=updated=0; batch=true; }
        const map = new Map(pending.map(p=>[p.id,p]));
        for (const item of items) map.set(item.id,item);
        const next = map.get(priority);
        map.delete(priority);
        pending = [...map.values()];
        if (next) pending.unshift(next);
        if (running && next && running.person !== priority) running.abort();
        if (!running) publish('等待同步 · '+pending.length+' 个角色与群聊');
        schedule();
    }
    function all() {
        if (!enabled) return;
        const c = context();
        const items = sources(c);
        if (!items.length) publish('暂无角色和群聊');
        else queue(items,owner(c));
    }
    function prioritize() {
        if (!enabled) return;
        const c = context(), id = owner(c);
        if (id) queue(sources(c).filter(p=>p.id===id),id);
    }
    function lock(fn,signal) {
        return navigator.locks ? navigator.locks.request(key,{signal},fn) : fn();
    }
    async function run() {
        if (!enabled || running || !pending.length || !activity.enabled || generating || manual || document.hidden) return;
        const person = pending[0];
        const job = running = new AbortController();
        job.person = person.id;
        let timeout, expired = false;
        const progress = (current,total) => {
            clearTimeout(timeout);
            timeout = setTimeout(()=>{ expired=true; job.abort(); },90000);
            if (!job.signal.aborted) publish('同步 '+(done+1)+' / '+(done+pending.length)+(current ? ' · 档案 '+current+' / '+total : ''));
        };
        progress();
        try {
            index ??= openIndex(key);
            updated += await lock(()=>syncPerson(context(),person,job.signal,index,activity.backfill,progress,new Date(),{...activity.clock?.value}),job.signal);
        } catch {
            if (!job.signal.aborted || expired) failed++;
        } finally {
            clearTimeout(timeout);
            if (!job.signal.aborted || expired) { pending=pending.filter(p=>p.id!==person.id); done++; }
            running = null;
            schedule(180);
        }
    }
    function set(value,save=true) {
        prompted = true;
        enabled = value;
        if (save) {
            try { localStorage.setItem(key,value?'on':'off'); } catch {}
        }
        if (value) {
            publish('等待同步');
            all();
        } else {
            pause();
            pending = [];
            batch = false;
            publish('');
            if (index || pref === 'on') {
                index ??= openIndex(key);
                index.clear().catch(()=>publish('本地同步索引清理失败'));
            }
        }
    }
    on('APP_READY',all);
    on('CHAT_CHANGED',prioritize);
    on('CHARACTER_RENAMED',all);
    on('GENERATION_STARTED',(_type,_opts,dryRun)=>{
        if (dryRun) return;
        generating = true;
        pause();
        schedule();
        // Slash commands can exit before the Stop button appears, without an END event.
        clearInterval(watchdog);
        watchdog = setInterval(()=>{
            const stop = document.getElementById('mes_stop');
            const proc = context().streamingProcessor;
            if (stop && getComputedStyle(stop).display === 'none' &&
                (!proc || proc.isFinished || proc.isStopped || proc.abortController?.signal.aborted)) resume();
        },30000);
    });
    const resume = ()=>{clearInterval(watchdog); generating=false; schedule(1200);};
    on('GENERATION_ENDED',resume);
    on('GENERATION_STOPPED',resume);
    function checkDate() {
        const today = dayKey(new Date());
        if (day !== today) { day=today; all(); }
    }
    setInterval(checkDate,60000);
    document.addEventListener('visibilitychange',()=>{checkDate();schedule();});
    window.addEventListener('pagehide',pause);
    window.addEventListener('pageshow',()=>schedule());
    window.addEventListener('storage',e=>{
        if (e.key===key || !e.key) set(e.newValue==='on',false);
    });
    all();
    return {
        set,
        get enabled() { return enabled; },
        get status() { return status; },
        prompt() {
            if (prompted || !activity.enabled) return false;
            prompted = true;
            try { localStorage.setItem(key,'off'); } catch {}
            return true;
        },
        changed() {
            if (!activity.enabled) pause();
            if (enabled && activity.enabled) all();
            else schedule();
        },
        hold(value) {
            manual = value;
            if (value) pause();
            schedule();
        },
        async exclusive(signal,task) {
            return lock(task,signal);
        },
        async invalidate(list) {
            if (!enabled) return;
            index ??= openIndex(key);
            // A manual refresh can find edits invisible to summary metadata.
            for (const item of list) {
                const marker = item.id+':complete';
                const record = await index.get(marker);
                await index.remove(marker);
                for (const k of record?.keys || []) await index.remove(k);
            }
        },
    };
}
