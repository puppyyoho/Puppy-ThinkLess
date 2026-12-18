import assert from 'node:assert/strict';
import { collect, countOutput, normalize, prepare, routeOf } from '../core.js';
import { snapshot } from '../history.js';
import { diagnosis, localDay, week, summarize } from '../reports.js';
import { createMemory, profileFor } from '../profiles.js';

const ctx = {chatCompletionSettings:{
    chat_completion_source:'custom', custom_model:'pg-gemini-4-neon',
    preset_settings_openai:'private-preset', custom_url:'https://user:pass@first.test/v1/?key=SECRET',
}};
const base = normalize({mode:'soft', budget:128, words:1500});
const profiles = createMemory(base);
const a = profileFor(ctx);
const req = {chat_completion_source:'custom',model:'pg-gemini-4-neon',custom_url:'https://first.test/v1',messages:[]};
assert.equal(a.id,profileFor(ctx,req).id);
const b = profileFor(ctx,{...req,model:'pg-gemini-4-carbon'});
const c = profileFor(ctx,{...req,custom_url:'https://second.test/v1'});
const d = profileFor(ctx,{...req,chat_completion_source:'vertexai'});
const e = profileFor({chatCompletionSettings:{...ctx.chatCompletionSettings,preset_settings_openai:'another'}});
const f = profileFor(ctx,{...req,chat_completion_source:'vertexai',vertexai_region:'us-west1'});
assert.equal(new Set([a,b,c,d,e,f].map(x=>x.id)).size,6);
profiles.select(a);
profiles.toggle(true);
Object.assign(profiles.view,{budget:256,words:4200,tagMode:'manual',tagName:'plot',protection:'full',transport:'google'});
profiles.save();
for (const other of [b,c,d,e,f]) {
    profiles.select(other);
    assert.equal(profiles.view.words,1500);
    assert.equal(profiles.view.tagMode,'auto');
    assert.equal(profiles.view.transport,'standard');
}
profiles.select(b);
profiles.view.mode = 'off';
profiles.save();
assert.equal(profiles.resolve(b).mode,'off');
assert.equal(profiles.resolve(a).mode,'soft');
assert.equal(base.mode,'soft');
assert.doesNotMatch(JSON.stringify(base),/SECRET|private-preset|first\.test|second\.test|user:pass/);
const restored = createMemory(JSON.parse(JSON.stringify(base)));
restored.select(a);
assert.equal(restored.view.words,4200);
assert.equal(restored.view.budget,256);
assert.equal(restored.view.tagName,'plot');
const yaml = {parse:JSON.parse,stringify:JSON.stringify};
const google = structuredClone(req);
prepare(google,restored.view,yaml);
assert.equal(routeOf(google,restored.view,yaml),'google');
restored.toggle(false);
assert.equal(restored.view.transport,'standard');
restored.toggle(true);
assert.equal(restored.view.transport,'google');
restored.forget();
assert.equal(restored.view.words,1500);
assert.equal(restored.resolve(b).mode,'off');
console.log('PASS: profile isolation, switch, persistence, forget, actual request routing');

const r = {outputChars:0,stream:true,protect:true,family:'Carbon',tagName:'story-record',mode:'soft',route:'standard',hintSent:true};
for (const content of ['<','story-re','cord>甲','乙</stor','y-record>正文，123！']) {
    collect({choices:[{delta:{content,reasoning_content:'not visible'}}]},r,1);
}
countOutput(r,'',true);
assert.equal(r.outputChars,7);
const vertex = {outputChars:0};
collect({candidates:[{content:{parts:[{thought:true,text:'private'},{text:'你好。'}]}}]},vertex,2);
assert.equal(vertex.outputChars,2);
const row = snapshot({...r,thoughts:0,model:'SECRET',messages:['PRIVATE'],tagName:'SECRET'},10);
assert.doesNotMatch(JSON.stringify(row),/SECRET|PRIVATE|story-record|正文，|partialTag/);
assert.match(diagnosis(row),/原生思考 0 tokens/);
assert.match(diagnosis({...row,thoughts:null,status:'HTTP 429'}),/HTTP 429/);
assert.match(diagnosis({...row,thoughts:null}),/未收到分项/);
assert.doesNotMatch(diagnosis({...row,status:'SECRET',route:'SECRET',mode:'SECRET',family:'SECRET',chars:'SECRET',tagName:'SECRET'}),/SECRET/);
console.log('PASS: visible word counters, zero vs missing metrics, diagnostic fields');

const now = new Date(2026,0,2,0,2);
const dates = week(now);
assert.equal(dates.length,7);
const yesterday = new Date(2026,0,1,23,59);
const old = new Date(2025,11,22);
const values = Array.from({length:68},()=>({...row,at:+now,first:1}));
values.push({...row,at:+yesterday,first:null,status:'已停止'},{...row,at:+old});
const overflow = summarize(values.slice(50),{},dates);
const totals = summarize(values.slice(0,50),overflow,dates);
assert.deepEqual(totals,summarize(values,{},dates));
assert.deepEqual(totals[localDay(now)],{count:68,complete:68,chars:476,wait:68,samples:68});
assert.deepEqual(totals[localDay(yesterday)],{count:1,complete:0,chars:7,wait:0,samples:0});
assert.equal(totals[localDay(old)],undefined);
assert.equal(summarize(values.slice(1,50),overflow,dates)[localDay(now)].count,67);
console.log('PASS: daily totals across local midnight, 50-row rollover, deletion and expiry');
