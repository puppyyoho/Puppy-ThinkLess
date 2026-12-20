import { blank, dayKey, identity, timingPrefs, intervals, openJournal, owner } from './journal.js?v=2.8.0-beta.5';
import { countOutput } from './core.js?v=2.8.0-beta.5';

const heartbeat = 15000;

export function trackActivity(context, settings, host, open = openJournal) {
    const ctx = context();
    if (!settings.reportId) {
        settings.reportId = Array.from(crypto.getRandomValues(new Uint32Array(3))).join('-');
        settings.reportOn = settings.monitor !== false && settings.mode !== 'off';
        ctx.saveSettingsDebounced();
    }
    const clock = timingPrefs(settings.reportId);
    const store = open(settings.reportId);
    let enabled = !!settings.reportOn, failed = false, browsing = false;
    // After the first tracked instant, archive imports may fill in messages
    // but cannot reconstruct which tab was in front.
    function startClock() {
        if (!enabled || clock.value.liveSince) return;
        clock.value.liveSince = Date.now();
        try { clock.save(); } catch { failed = true; }
    }
    startClock();
    let waitForChat = false, pageHidden = false;
    let id = null, since = 0, last = 0, activeUntil = 0;
    let generation, continuation, epoch = 0;
    const reports = new WeakSet();
    const seen = new WeakMap();
    const on = (name,fn) => {
        if (ctx.eventTypes[name]) ctx.eventSource.on(ctx.eventTypes[name],fn);
    };
    const write = row => store.append(row).catch(()=>{failed = true;});
    function tick(now = Date.now()) {
        if (!id) return;
        const until = clock.value.mode === 'stay' ? now :
            Math.min(now,Math.max(activeUntil,generation?.id === id ? generation.deadline : 0));
        // Never credit a suspended page for a long gap between heartbeats.
        if (now >= last && now-last <= heartbeat*3) {
            for (const row of intervals(id,last,until,since)) write(row);
        } else since = now;
        last = now;
        if (until < now) id = null;
    }
    function pause() {
        tick();
        id = null;
    }
    function currentChat() {
        const c = context();
        return c.chatId == null || c.chatId === '' ? null : owner(c);
    }
    function engage() {
        if (!enabled || browsing || pageHidden || document.hidden || !document.hasFocus()) return;
        waitForChat = false;
        const now = Date.now();
        const next = currentChat();
        if (next !== id || (clock.value.mode === 'active' && now > activeUntil)) tick(now);
        if (next !== id) {
            id = next;
            last = since = now;
        }
        activeUntil = now+clock.value.idle*60000;
    }
    function switchChat() {
        pause();
        waitForChat = false;
        generation = continuation = null;
        engage();
    }
    window.addEventListener('focus',engage);
    window.addEventListener('blur',pause);
    window.addEventListener('storage',event=>{
        if (event.key !== clock.key || !event.newValue) return;
        const next = timingPrefs(settings.reportId).value;
        if (next.mode !== clock.value.mode || next.idle !== clock.value.idle) {
            pause();
            Object.assign(clock.value,next);
            if (!waitForChat) engage();
        } else Object.assign(clock.value,next);
    });
    window.addEventListener('pagehide',()=>{ pageHidden = true; pause(); });
    window.addEventListener('pageshow',()=>{ pageHidden = false; engage(); });
    document.addEventListener('visibilitychange',()=>document.hidden ? pause() : engage());
    for (const event of ['pointerdown','wheel','touchmove','keydown','input']) {
        document.addEventListener(event,e=>{
            if (!e.isTrusted || !enabled || e.composedPath().includes(host)) return;
            if (id && clock.value.mode === 'stay') return;
            if (id && Date.now() < activeUntil) activeUntil = Date.now()+clock.value.idle*60000;
            else engage();
        },{capture:true,passive:true});
    }
    setInterval(()=>{
        if (!enabled || browsing) return;
        if (!id) {
            if (clock.value.mode === 'stay' && !waitForChat) engage();
            return;
        }
        if (document.hidden || !document.hasFocus()) pause();
        else if (currentChat() !== id) switchChat();
        else tick();
    },heartbeat);
    on('APP_READY',engage);
    on('CHAT_CHANGED',switchChat);
    on('CHARACTER_RENAMED',(oldName,newName)=>{
        if (!oldName || !newName || oldName === newName) return;
        pause();
        store.change(identity(false,oldName),identity(false,newName)).catch(()=>{failed = true;});
        engage();
    });
    on('GENERATION_STARTED',(type,opts,dryRun)=>{
        if (!enabled || dryRun || ['quiet','impersonate'].includes(type)) return;
        engage();
        const c = context();
        generation = {id:owner(c), chat:c.chatId, deadline:Date.now()+30*60*1000};
        // SillyTavern can signal GENERATION_ENDED before the final MESSAGE_RECEIVED.
        continuation = type === 'continue' ? {...generation,prefix:c.chat?.at(-1)?.mes?.length || 0} : null;
    });
    function finish() {
        if (!generation) return;
        tick();
        generation = null;
        if (id) activeUntil = Date.now()+clock.value.idle*60000;
    }
    on('GENERATION_STOPPED',finish);
    on('GENERATION_ENDED',finish);
    function record(index,type,user) {
        if (!enabled || ['first_message','quiet','impersonate'].includes(type)) return;
        const c = context(), key = owner(c), message = c.chat?.[index];
        if (!key || !message || !!message.is_user !== user || message.is_system || typeof message.mes !== 'string') return;
        if (!user && generation && (generation.id !== key || generation.chat !== c.chatId)) return;
        const marker = [message.swipe_id,message.gen_finished,message.mes.length].join('/');
        if (seen.get(message) === marker) return;
        seen.set(message,marker);
        const row = blank(key,dayKey(new Date()));
        if (user) { row.sent++; engage(); }
        else {
            const same = continuation?.id === key && continuation.chat === c.chatId;
            const body = message.mes.slice(type === 'continue' && same ? continuation.prefix : 0);
            continuation = null;
            if (!body.trim() || body === '...') return;
            const count = {outputChars:0};
            countOutput(count,body,true);
            row.replies++;
            row.chars = count.outputChars;
        }
        write(row);
    }
    on('MESSAGE_SENT',i=>record(i,'sent',true));
    on('MESSAGE_RECEIVED',(i,type)=>record(i,type,false));
    engage();
    return {
        clock,
        get enabled() { return enabled; },
        get failed() { return failed; },
        browsing(value) {
            browsing = value;
            if (value) pause();
            else if (!waitForChat) engage();
        },
        enable(value) {
            pause();
            generation = continuation = null;
            epoch++;
            settings.reportOn = enabled = value;
            startClock();
            ctx.saveSettingsDebounced();
            engage();
        },
        begin(request) {
            if (!enabled || ['quiet','impersonate'].includes(request.type)) return;
            const key = owner(context());
            if (!key) return;
            const ticket = {epoch,row:blank(key,dayKey(new Date()))};
            reports.add(ticket);
            return ticket;
        },
        complete(ticket, r) {
            if (!enabled || !reports.delete(ticket) || ticket.epoch !== epoch) return;
            const row = ticket.row;
            row.requests = 1;
            row[r.family === 'Neon' ? 'neon' : r.family === 'Carbon' ? 'carbon' : 'other'] = 1;
            row.complete = Number(r.status === '已完成' || !!r.localDone);
            if (Number.isFinite(r.first)) { row.wait = Math.round(r.first*1000); row.samples = 1; }
            const tokens = r.total ?? r.candidates;
            if (Number.isSafeInteger(tokens) && tokens >= 0) { row.tokens = tokens; row.measured = 1; }
            write(row);
        },
        read(from,to) { tick(); return store.read(from,to); },
        backfill(rows,signal) { return store.backfill(rows,signal); },
        async manage(change) {
            pause();
            epoch++;
            await change(store);
            failed = false;
            waitForChat = true;
        },
    };
}
