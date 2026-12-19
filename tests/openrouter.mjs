import assert from 'node:assert/strict';
import { isOpenRouter, normalize, matches, prepare, routeOf, collect, readUsage, compare } from '../core.js';
import { profileFor } from '../profiles.js';
import { snapshot } from '../history.js';
import { channels } from '../advice.js';
import { diagnosis } from '../reports.js';
import { strategy } from '../insights.js';

const yaml = {parse:JSON.parse, stringify:JSON.stringify};
const s = normalize({usage:true,transport:'google',preserve:false});
const native = {chat_completion_source:'openrouter',model:'google/gemini-4-neon',stream:true,
    provider:['Google AI Studio'],allow_fallbacks:false,include_reasoning:false,reasoning_effort:'high'};
for (const model of [native.model,'google/gemini-4-carbon:online']) {
    for (const stream of [true,false]) for (const include_reasoning of [true,false]) {
        const d = {...native,model,stream,include_reasoning};
        const expected = {...d,reasoning_effort:'low'};
        assert.match(prepare(d,s),/OpenRouter/);
        assert.deepEqual(d,expected);
        assert.equal(routeOf(d,s),'openrouter');
        d.reasoning_effort = 'medium';
        assert.equal(routeOf(d,s),'skip');
    }
}
for (const model of [null,'OR_Website','openrouter/auto','other/model','pg4n']) {
    const d = {...native,model};
    assert.equal(matches(d,s),false);
    assert.equal(prepare(d,s),'');
    assert.deepEqual(d,{...native,model});
}
assert.ok(matches({...native,model:'my-model'},{...s,alias:'my-model'}));
const custom = {...native,chat_completion_source:'custom',custom_url:'https://openrouter.ai/api/v1/'};
for (const url of ['https://openrouter.ai.example/api/v1','https://relay.test/?q=openrouter.ai',
    'https://openrouter.ai@relay.test/api/v1','https://openrouter.ai/other','bad']) {
    assert.equal(isOpenRouter({...custom,custom_url:url}),false);
}
for (const req of [native,custom]) for (const mode of ['prompt','preset','off']) {
    const d = {...req};
    prepare(d,{...s,mode},yaml);
    assert.deepEqual(d,req);
}
const body = {provider:{order:['Google']},reasoning:{exclude:true},max_tokens:4096};
const d = {...custom,custom_include_body:JSON.stringify(body)};
prepare(d,s,yaml);
assert.deepEqual(JSON.parse(d.custom_include_body),{...body,reasoning:{exclude:true,effort:'low'}});
assert.ok(!('reasoning_effort' in d));
assert.equal(routeOf(d,s,yaml),'openrouter');
for (const override of [{reasoning:{max_tokens:500}}, {reasoning:{enabled:false}}, {reasoning:{effort:'high'}},
    {reasoning:null}, {reasoning:[]}, {thinking:{}}, {reasoning_effort:'medium'}, {model:'other'}]) {
    const original = {...custom,custom_include_body:JSON.stringify(override)};
    const copy = {...original};
    prepare(copy,s,yaml);
    assert.deepEqual(copy,original);
    assert.equal(routeOf(copy,s,yaml),'skip');
}
for (const original of [{...custom,custom_exclude_body:'["reasoning"]'},{...custom,custom_include_body:'{'}]) {
    const copy = {...original};
    prepare(copy,s,yaml);
    assert.deepEqual(copy,original);
    assert.equal(routeOf(copy,s,yaml),'skip');
}

const cfg = {...native,openrouter_model:native.model,custom_url:'https://relay.test?key=private',preset_settings_openai:'P'};
const ctx = {chatCompletionSettings:cfg};
const p = profileFor(ctx);
assert.equal(p.openrouter,true);
assert.equal(p.id,profileFor(ctx,native).id);
assert.equal(p.id,profileFor({chatCompletionSettings:{...cfg,custom_url:'https://different.test'}}).id);
assert.notEqual(p.channelId,profileFor(ctx,custom).channelId);
assert.notEqual(p.channelId,profileFor(ctx,{...native,chat_completion_source:'vertexai'}).channelId);
assert.equal(profileFor({chatCompletionSettings:{...cfg,openrouter_model:'OR_Website'}}),undefined);
const r = {stream:true,openrouter:true,channelId:p.channelId,mode:'low',route:'openrouter'};
collect({choices:[{delta:{reasoning_details:[{type:'reasoning.encrypted',data:'private'}]}}]},r,1);
assert.equal(r.reasoningAt,undefined);
assert.equal(r.fragmentUnits,undefined);
assert.doesNotMatch(compare(r,true),/开启/);
let clock = 1;
const frames = [
    {choices:[{delta:{reasoning:'abcd',reasoning_details:[{type:'reasoning.text',text:'abcd'}]}}]},
    {choices:[{delta:{content:'正文'},finish_reason:'stop'}]},
    {choices:[],usage:{completion_tokens:82,completion_tokens_details:{reasoning_tokens:12}}},
];
const sse = ': OPENROUTER PROCESSING\n\n'+frames.map(x=>'data: '+JSON.stringify(x)+'\n\n').join('')+'data: [DONE]\n\n';
await readUsage(new Response(sse),r,()=>++clock);
assert.deepEqual([r.reasoningAt,r.first,r.fragmentUnits,r.thoughts,r.total],[2,3,4,12,82]);
const row = snapshot(r,5);
assert.match(strategy(row),/OpenRouter/);
assert.match(diagnosis(row),/OpenRouter LOW/);
assert.equal([...channels([row]).values()][0].openrouter,true);
assert.doesNotMatch(JSON.stringify(row),/private|abcd|正文/);
const nonstream = {openrouter:true};
await readUsage(Response.json({choices:[{message:{content:'ok'},finish_reason:'stop'}],
    usage:{completion_tokens:23,completion_tokens_details:{reasoning_tokens:0}}}),nonstream,()=>3);
assert.equal(nonstream.thoughts,0);
assert.equal(nonstream.total,23);
console.log('PASS: OpenRouter native and custom, conflicts, profile isolation, streaming, JSON and history');
