import assert from 'node:assert/strict';
import { normalize, matches, prepare, requestSettings, routeOf, readUsage, compare } from '../core.js';
import { connectionFor } from '../profiles.js';
import { snapshot } from '../history.js';
import { channelName, strategy } from '../insights.js';
import { diagnosis } from '../reports.js';
import { advise, channels } from '../advice.js';

const yaml = {parse:JSON.parse, stringify:JSON.stringify};
const settings = normalize({mode:'soft',usage:true,composition:true,resume:true,protection:'full',
    tagMode:'manual',transport:'google',vertexPrefix:true,alias:'my-model'});
const original = structuredClone(settings);
for (const source of ['custom','openai']) {
    const native = source === 'openai';
    const channel = native ? 'OpenAI' : 'OpenAI 兼容';
    const data = {chat_completion_source:source,model:'relay-4n',type:'normal',stream:true,
        reasoning_effort:'high',include_reasoning:true,stream_options:{include_usage:false},
        messages:[{role:'system',content:'<story-record>private</story-record>'},{role:'user',content:'Hello'}]};
    for (const stream of [false,true]) {
        const d = {...data,stream};
        const before = structuredClone(d);
        const s = requestSettings(d,settings,yaml);
        assert.equal(matches(d,settings),false);
        assert.equal(s.mode,'observe');
        assert.equal(s.protection,'check');
        assert.ok(!s.resume && !s.usage && !s.composition && !s.vertexPrefix);
        assert.equal(prepare(d,s,yaml),'');
        assert.deepEqual(d,before);
        const r = {...d,mode:s.mode,openai:native,route:routeOf(d,s,yaml),profileId:'p',channelId:'ch'};
        assert.equal(r.route,'observe');
        assert.doesNotMatch(compare(r,true),/开启/);
        const response = stream
            ? new Response('data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\ndata: {"usage":{"completion_tokens":26}}\n\ndata: [DONE]\n\n')
            : Response.json({choices:[{message:{content:'ok'},finish_reason:'stop'}],
                usage:{completion_tokens:26,completion_tokens_details:{reasoning_tokens:0}}});
        await readUsage(response,r,()=>2);
        const row=snapshot(r,4);
        assert.equal(row.status,'已完成');
        assert.equal(row.total,26);
        assert.equal(row.thoughts,stream ? undefined : 0);
        assert.equal(channelName(row),channel);
        assert.equal(channelName([...channels([row]).values()][0]),channel);
        assert.match(strategy(row),/仅统计/);
        assert.match(diagnosis(row),/未修改请求/);
        assert.doesNotMatch(JSON.stringify(row)+diagnosis(row),/private|relay-4n|Hello|LOW/);
        const sample = {...row,first:2,words:10,chars:30,closed:true,protect:true};
        assert.deepEqual(advise([sample,sample,sample],{id:'p'}),[]);
    }
    for (const change of [{mode:'off'},{monitor:false}]) {
        assert.equal(requestSettings(data,{...settings,...change},yaml),undefined);
    }
    for (const change of [{type:'quiet'},{type:'impersonate'},{json_schema:{}}]) {
        assert.equal(requestSettings({...data,...change},settings,yaml),undefined);
    }
    for (const model of ['[channel]NEON','4carbon','MY-model']) {
        const d = {...data,model};
        const s = requestSettings(d,settings,yaml);
        assert.equal(s,settings);
        const note=prepare(d,s,yaml);
        if (native) {
            assert.match(note,/转发未确认/);
            assert.equal(d.reasoning_effort,'low');
            assert.equal(d.custom_include_body,undefined);
            assert.deepEqual(d.stream_options,{include_usage:false});
            assert.equal(routeOf(d,s,yaml),'openai');
        } else assert.equal(routeOf(d,s,yaml),'google');
    }
}
assert.deepEqual(settings,original);
for (const custom_include_body of ['{"model":"other"}','{broken']) {
    const d = {chat_completion_source:'custom',model:'neon',custom_include_body};
    const s = requestSettings(d,settings,yaml);
    assert.equal(s.mode,'observe');
    assert.equal(prepare(d,s,yaml),'');
    assert.equal(d.custom_include_body,custom_include_body);
}
for (const chat_completion_source of ['vertexai','openrouter','makersuite']) {
    assert.equal(requestSettings({chat_completion_source,model:'other'},settings,yaml),undefined);
}
const cfg = {chat_completion_source:'openai',preset_settings_openai:'preset',openai_model:'model',
    reverse_proxy:'https://relay.test/private?key=SECRET',custom_model:'other'};
const ctx = {chatCompletionSettings:cfg};
const profile = connectionFor(ctx);
assert.equal(profile.model,'model');
assert.equal(profile.id,connectionFor(ctx,{...cfg,model:'model'}).id);
assert.notEqual(profile.id,connectionFor(ctx,{...cfg,model:'model',reverse_proxy:''}).id);
assert.notEqual(profile.channelId,connectionFor(ctx,{chat_completion_source:'custom',custom_url:cfg.reverse_proxy,model:'model'}).channelId);
assert.doesNotMatch(JSON.stringify(profile),/relay|private|SECRET/);
console.log('PASS: OpenAI and custom observation, request integrity, usage, diagnostics and channel isolation');
