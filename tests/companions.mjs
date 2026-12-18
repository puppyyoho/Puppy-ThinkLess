import assert from 'node:assert/strict';
import { period, blank, intervals, combine, reconcile, identity, validateBackup, breakdown } from '../journal.js';
import { collector } from '../backfill.js';
import { collection, commemorations } from '../album.js';
import { profileFor } from '../profiles.js';
import { advise, channels } from '../advice.js';
import { snapshot } from '../history.js';
import { liveStats } from '../core.js';

const id=identity(false,'secret.png'), other=identity(false,'A.png');
assert.equal(period('year',new Date(2024,1,29)).days.length,366);
assert.equal(period('year',new Date(2024,1,29),-1).days[0],'2023-01-01');
const origin=+new Date(2024,1,29,10), minute=60000;
const span=(a,b)=>intervals(id,origin+a*minute,origin+b*minute,origin+a*minute)[0];
const live=span(20,30);
combine(live,span(24,32));
assert.equal(live.ms,12*minute);
const history=(gap,reading=0)=>{
    const data=collector(id,origin+40*minute,{gap,reading});
    data.addFile([{is_user:true,send_date:origin,mes:'user'},
        {is_user:false,send_date:origin+10*minute,mes:'字'.repeat(8000)}]);
    return data.finish().rows[0];
};
assert.equal(history(5).ms,0);
assert.equal(history(5,500).ms,10*minute);
const earlier=history(15);
const day=reconcile(live,earlier);
assert.equal(day.ms,22*minute);
assert.equal(reconcile(day,earlier),null);
const full=reconcile(day,history(15,500));
assert.equal(full.ms,32*minute);
assert.equal(full.longest,32*minute);
assert.equal(reconcile(full,earlier).ms,day.ms);
const before=span(5,15);
const merged=reconcile(before,earlier);
assert.deepEqual(breakdown(merged),[10*minute,5*minute,0]);
assert.deepEqual(validateBackup({format:'puppy-journal-1',rows:[merged]}),[merged]);
for (const bad of [[[0,'secret',10]],[[10,origin,origin-1]],[[10,origin,origin+minute]]]) {
    assert.throws(()=>validateBackup({format:'puppy-journal-1',rows:[{...merged,live:bad}]}));
}
console.log('PASS: leap years, disjoint and overlapping minutes, reading, repeat sync, numeric backup');
const message=(day,who=id)=>({...blank(who,day),sent:1,replies:1});
const data=collection([message('2023-12-31'),message('2024-01-01'),message('2024-01-02',other),
    {...message('2024-02-29'),chars:1000000},span(10,12)]);
assert.equal(data.badges.length,132);
for (const field of ['name','id']) assert.equal(new Set(data.badges.map(b=>b[field])).size,132);
assert.equal(data.people.find(p=>p.id===id).streak,2);
assert.equal(collection([span(1,2)]).badges.filter(b=>b.earned).length,0);
for (const name of ['百万字作家','跨年钟声','多一天的你']) assert.ok(data.badges.find(b=>b.name===name)?.earned);
assert.ok(!data.badges.find(b=>b.name==='百日陪伴')?.earned);
assert.deepEqual(commemorations(data.people,{dates:{[id]:'2020-01-04'}},'2024-01-04').map(x=>x[1]),['今天是你们的纪念日','累计收到百万字']);
assert.equal(commemorations(data.people,{million:{[id]:true}},'2024-01-06')[0][1],'相遇第 7 天');
console.log('PASS: 132 unique badges, historical awards, per-role streaks and reminders');

const cfg={chat_completion_source:'custom',custom_model:'neon',preset_settings_openai:'SECRET',custom_url:'https://relay.test/path?key=SECRET'};
const profile=profileFor({chatCompletionSettings:cfg});
const alt=profileFor({chatCompletionSettings:{...cfg,preset_settings_openai:'other'}});
assert.notEqual(profile.id,alt.id);
assert.equal(profile.channelId,alt.channelId);
const rows=[];
for (const mode of ['soft','low']) for (let i=0;i<3;i++) rows.push(snapshot({
    channelId:profile.channelId,profileId:profile.id,mode,route:'standard',family:'Neon',stream:true,protect:true,words:1000,
    tagMode:'manual',tagName:'SECRET',closed:true,chars:i===1 && mode==='soft'?500:1100,packetAt:0,
    thoughts:i===0?0:undefined,first:mode==='soft'?1:[2,4,90][i],
},100));
assert.ok(!JSON.stringify(rows).includes('SECRET'));
assert.equal(advise(rows,alt).length,0);
assert.equal(advise(rows.slice(0,2),profile).length,0);
assert.equal(advise(rows,profile)[0].first,4);
assert.equal(advise(rows,profile)[0].pass,3);
assert.equal(advise(rows.map((r,i)=>i===4?{...r,route:'skip'}:r),profile).length,1);
assert.equal(advise(rows.map((r,i)=>i===4?{...r,tagId:'other'}:r),profile).length,1);
const [c]=channels([...rows,{...rows[0],route:'google',status:'HTTP 429'}]);
assert.equal(c.routes.get('google').ok,0);
assert.equal(c.ok,6);
assert.equal(c.thoughts,2);
assert.equal(c.stream,6);
assert.equal(liveStats({first:2,stream:true,outputChars:600},12,false).metrics.speed,'60字/s');
console.log('PASS: recommendation isolation, sampling threshold, median, response evidence and capsule speed');
