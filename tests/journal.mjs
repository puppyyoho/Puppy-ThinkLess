import assert from 'node:assert/strict';
import { blank, combine, dayKey, identity, intervals, owner, period, stats, timingPrefs, validateBackup } from '../journal.js';
import { trackActivity } from '../activity.js';

const now = new Date(2026,0,1,0,2);
const month = period('month',now);
assert.equal(month.days[0],'2026-01-01');
assert.equal(period('month',new Date(2024,2,31),-1).days.length,29);
assert.equal(period('month',new Date(2026,2,31),-1).days.length,28);
assert.equal(period('week',now).days[0],'2025-12-29');
assert.equal(period('week',now).days.at(-1),'2026-01-04');
const a = identity(false,'A.png'), b = identity(false,'B.png');
const start = +now-300000;
const midnight = intervals(a,start,+now,start);
assert.deepEqual(midnight.map(r=>r.ms),[180000,120000]);
assert.deepEqual(midnight.map(r=>r.longest),[180000,120000]);
assert.equal(midnight[0].hours[23],180000);
const rows = [...midnight,...intervals(b,+now,+now+60000,+now)];
const week = stats(rows,period('week',now));
assert.equal(week.ms,360000);
assert.equal(week.byDay.size,2);
assert.equal(stats(rows,month,a).ms,120000);
assert.deepEqual(week.ranking.map(r=>r.id),[a,b]);
assert.equal(stats(rows,month).hours[0],180000);
const pack = {format:'puppy-journal-1',rows};
assert.deepEqual(validateBackup(pack),rows);
assert.throws(()=>validateBackup({...pack,rows:[...rows,rows[0]]}));
for (const bad of [{ms:-1},{hours:[]},{id:'fake'},{day:'2026-02-31'},{sent:1.2},{longest:1e15}]) {
    assert.throws(()=>validateBackup({...pack,rows:[{...rows[0],...bad}]}));
}
assert.deepEqual(validateBackup({...pack,rows:[{...rows[0],private:'no'}]}),[rows[0]]);
console.log('PASS: local midnight splits, Monday weeks, leap months, per-card totals and strict backup import');

const handlers = {};
const listen = (name,fn)=>handlers[name]=fn;
const ctx = {
    characters:[{avatar:'A.png'},{avatar:'B.png'}],characterId:0,chatId:'test',chat:[],
    eventTypes:new Proxy({},{get:(_,k)=>k}),eventSource:{on:listen},saveSettingsDebounced(){},
};
let focused=true, clock=+new Date(2026,2,4,10,0), pulse;
const oldNow=Date.now, oldInterval=globalThis.setInterval;
globalThis.window={addEventListener:listen};
globalThis.document={hasFocus:()=>focused,hidden:false,addEventListener:listen};
globalThis.setInterval=fn=>{pulse=fn;};
const storage = new Map([['puppy.clock.test',JSON.stringify({idle:8,gap:12,reading:600})]]);
globalThis.localStorage={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)};
Date.now=()=>clock;
const records=[];
const db={append:async row=>records.push(row),read:async()=>records};
const activity=trackActivity(()=>ctx,{reportId:'test',reportOn:true},null,()=>db);
const advance=seconds=>{
    while(seconds>0) {
        const delta=Math.min(seconds,15);
        clock+=delta*1000;
        pulse();
        seconds-=delta;
    }
};
const total=id=>records.filter(r=>r.id===id).reduce(combine,blank());
const firstEnabled = clock;
assert.deepEqual(activity.clock.value,{mode:'stay',idle:8,gap:12,reading:600,liveSince:firstEnabled});
advance(1200);
assert.equal(total(a).ms,1200000);
assert.equal(total(a).longest,1200000);
document.hidden=true;
handlers.visibilitychange();
advance(300);
handlers.focus();
advance(60);
document.hidden=false;
handlers.visibilitychange();
advance(11);
handlers.pagehide();
advance(90);
handlers.pageshow();
advance(4);
assert.equal(total(a).ms,1215000);
ctx.characterId=1;
handlers.CHAT_CHANGED();
advance(600);
assert.equal(total(b).ms,600000);
activity.browsing(true);
advance(180);
activity.browsing(false);
clock+=3600000; // Missed heartbeats during OS suspend
pulse();
assert.equal(total(b).ms,600000);
ctx.chatId=undefined;
handlers.CHAT_CHANGED();
advance(50);
assert.equal(total(b).ms,600000);
ctx.chatId='test';
ctx.characterId=0;
handlers.CHAT_CHANGED();
clock=+new Date(2026,2,4,23,59,30);
pulse();
records.length=0;
advance(90);
assert.deepEqual([...new Set(records.map(r=>r.day))],['2026-03-04','2026-03-05']);
assert.equal(total(a).ms,90000);
activity.browsing(true);
activity.clock.save({...activity.clock.value,mode:'active',idle:5});
assert.equal(timingPrefs('test').value.mode,'active');
assert.equal(timingPrefs('test').value.liveSince,firstEnabled);
records.length=0;
activity.browsing(false);
console.log('PASS: foreground reading, background, page lifecycle, sleep, midnight, card changes and mode migration');
advance(360);
assert.equal(total(a).ms,300000);
handlers.GENERATION_STARTED('normal',{},false);
advance(420);
handlers.GENERATION_ENDED();
assert.equal(total(a).ms,720000);
focused=false;
handlers.blur();
advance(600);
assert.equal(total(a).ms,720000);
focused=true;
handlers.focus();
advance(30);
const ticket=activity.begin({type:'normal'});
ctx.characterId=1;
handlers.CHAT_CHANGED();
activity.complete(ticket,{status:'已完成',first:1.25,total:100});
activity.complete(ticket,{status:'已完成',first:1.25,total:100});
assert.equal(total(a).tokens,100);
assert.equal(total(b).tokens,0);
assert.equal(total(a).ms,750000);
advance(70);
activity.browsing(true);
advance(100);
assert.equal(total(b).ms,70000);
activity.browsing(false);
ctx.chatId='another';
handlers.CHAT_CHANGED();
advance(20);
assert.equal(total(b).ms,90000);
ctx.groupId='1';
handlers.CHAT_CHANGED();
advance(30);
assert.notEqual(owner(ctx),b);
assert.equal(total(owner(ctx)).ms,30000);
assert.equal(total(b).ms,90000);
ctx.chat=[{mes:'开场'}];
handlers.MESSAGE_RECEIVED(0,'first_message');
assert.equal(total(owner(ctx)).replies,0);
handlers.GENERATION_STARTED('continue',{},false);
handlers.GENERATION_ENDED();
ctx.chat[0].mes+='新增';
handlers.MESSAGE_RECEIVED(0,'continue');
handlers.MESSAGE_RECEIVED(0,'continue');
assert.equal(total(owner(ctx)).chars,2);
assert.equal(total(owner(ctx)).replies,1);
assert.equal(activity.begin({type:'quiet'}),undefined);
const pending=activity.begin({});
activity.enable(false);
advance(90);
activity.complete(pending,{total:88});
assert.equal(total(owner(ctx)).ms,30000);
assert.equal(total(owner(ctx)).tokens,0);
assert.doesNotMatch(JSON.stringify(records),/test|开场|新增|A\.png/);
// Two visible windows share the report, but only the focused one gets time.
records.length=0;
let foreground=0;
const tabs=[0,1].map(i=>{
    const events={};
    const addEventListener=(name,fn)=>events[name]=fn;
    const doc={hidden:false,hasFocus:()=>foreground===i,addEventListener};
    const tabContext={...ctx,groupId:null,characterId:i,eventSource:{on:addEventListener}};
    globalThis.window={addEventListener};
    globalThis.document=doc;
    const tracker=trackActivity(()=>tabContext,{reportId:'tabs',reportOn:true},null,()=>db);
    return {events,doc,tracker,pulse};
});
function fire(i,event) {
    globalThis.document=tabs[i].doc;
    if (event==='pulse') tabs[i].pulse();
    else tabs[i].events[event]();
}
for (let i=0;i<80;i++) {
    if (i===40) {
        foreground=1;
        fire(0,'blur');
        fire(1,'focus');
    }
    clock+=15000;
    fire(0,'pulse');
    fire(1,'pulse');
}
assert.deepEqual([total(a).ms,total(b).ms],[600000,600000]);
const pref=tabs[1].tracker.clock;
pref.save({...pref.value,mode:'active',idle:3});
globalThis.document=tabs[0].doc;
tabs[0].events.storage({key:pref.key,newValue:storage.get(pref.key)});
assert.equal(tabs[0].tracker.clock.value.mode,'active');
console.log('PASS: only the focused chat accrues time and the other window picks up the new mode');
Date.now=oldNow;
globalThis.setInterval=oldInterval;
console.log('PASS: inactivity, foreground streaming, hidden tabs, report pause, card switches, groups, continuations and opt-out');
