import assert from 'node:assert/strict';
import { test } from 'node:test';
import { backendMode } from '../native.js';
import { defaults, forwardingResult, prepare, requestSettings, routeOf, readUsage } from '../core.js';
import { routeSummary, startRoute, readRoute } from '../model-route.js';
import { snapshot } from '../history.js';
import { diagnosis } from '../reports.js';
import { battleReport } from '../battle.js';

// JSON is a subset of YAML. Exercise requests without a SillyTavern instance.
const settings = {...defaults, mode:'params'};
const request = source => ({chat_completion_source:source, model:'gemini-4-carbon', stream:true});
const doc = (textContent,control) => ({getElementById:()=>({textContent}), querySelector:()=>control});

test('version detection and legacy fallback', () => {
    assert.equal(backendMode({additional_parameters:{}},doc('1.19.1',true)), 'legacy');
    assert.equal(backendMode({},doc('SillyTavern 1.20.0',true)), 'native');
    assert.equal(backendMode({additional_parameters:{}},doc('1.20.1',false)), 'native');
    assert.equal(backendMode({additional_parameters:{}},doc('',true)), 'native');
    assert.equal(backendMode({},doc('1.20.1',false)), 'unknown');
    const d = request('vertexai');
    assert.equal(requestSettings(d,settings,JSON,'unknown').mode,'observe');
    prepare(d,requestSettings(d,settings,JSON,'legacy'),JSON);
    assert.equal(d.puppy_neon_low,true);
});

test('native request uses per-source parameters and no patch markers or receipts', () => {
    for (const source of ['openai','custom','vertexai']) {
        const d = request(source);
        d.model = 'gemini-helium';
        const first = {extra_body:{google:{other:true}}};
        const body = JSON.stringify([first]);
        if (source === 'custom') d.custom_include_body = body;
        else d.additional_parameters = {include_body:body,include_headers:'keep'};
        const s = requestSettings(d,{...settings,transport:'google',openaiTransport:'google'},JSON,'native');
        prepare(d,s,JSON);
        assert.equal(Object.keys(d).some(k=>k.startsWith('puppy_')),false);
        const route = routeOf(d,s,JSON);
        if (source !== 'custom') assert.equal(d.additional_parameters.include_headers,'keep');
        if (source === 'vertexai') {
            assert.equal(route,'vertex');
            assert.equal(d.reasoning_effort,'min');
            assert.equal(forwardingResult({nativeForward:true,route,effort:'minimal'},
                {ok:true,headers:new Headers({'X-Puppy-Vertex-Thinking':'MINIMAL'})}),undefined);
        } else {
            assert.equal(route,'google');
            assert.equal(d.reasoning_effort,undefined);
            const merged = JSON.parse(d.custom_include_body ?? d.additional_parameters.include_body);
            assert.deepEqual(merged,[first,{extra_body:{google:{thinking_config:{thinking_level:'minimal'}}}}]);
        }
    }
});

test('preserve conflicting, excluded, invalid and overridden requests', () => {
    for (const [params,mode] of [
        [{include_body:'{"reasoning_effort":"high"}'},'params'],
        [{exclude_body:'["reasoning_effort"]'},'params'],
        [{include_body:'{"model":"other"}'},'observe'],
        [{include_body:'{"messages":[]}'},'observe'],
        [{include_body:'invalid'},'observe'],
    ]) {
        const d = {...request('openai'),additional_parameters:params};
        const original = structuredClone(d);
        const s = requestSettings(d,settings,JSON,'native');
        assert.equal(s.mode,mode);
        prepare(d,s,JSON);
        assert.deepEqual(d,original);
        assert.equal(routeOf(d,s,JSON),mode === 'params' ? 'skip' : 'observe');
    }
});

test('usage-only additions preserve existing custom stream settings and effort', () => {
    const d = {...request('custom'),custom_include_body:'{"stream_options":{"other":true}}',reasoning_effort:'high'};
    const s = requestSettings(d,{...defaults,usage:true,mode:'prompt'},JSON,'native');
    prepare(d,s,JSON);
    assert.equal(d.reasoning_effort,'high');
    assert.deepEqual(JSON.parse(d.custom_include_body),[{stream_options:{other:true}},{stream_options:{include_usage:true}}]);
});

test('passive observation includes STOP, preserves stream and redacts private identifiers', async () => {
    const id = 'private-gemini-4-carbon';
    const r = {stream:true,modelRoute:startRoute(id),outputChars:0,outputUnits:0};
    const packets = [{model:id,choices:[{delta:{content:'hello'}}]},
        {model:id,modelVersion:'gemini-3.1-flash-lite-private',choices:[{finish_reason:'stop'}]},
        {usage:{completion_tokens:17}}];
    const text = packets.map(p=>'data: '+JSON.stringify(p)+'\n\n').join('')+'data: [DONE]\n\n';
    const response = new Response(text);
    await readUsage(response.clone(),r,()=>1);
    assert.equal(await response.text(),text);
    const row = snapshot(r,2);
    assert.equal(row.total,17);
    assert.equal(routeSummary(row).title,'返回标识变化');
    assert.equal(battleReport(row).title,'返回标识变化');
    assert.match(diagnosis(row),/Carbon → 3\.1 Flash Lite/);
    assert.doesNotMatch(JSON.stringify(row)+diagnosis(row),/private|hello/);
});

test('missing information stays unverified, model version takes priority', () => {
    assert.equal(routeSummary({}),undefined);
    for (const [data,title] of [
        [{},'路由待确认'],
        [{model:'gemini-4-carbon',modelVersion:'unknown'},'路由待确认'],
        [{response:{model_version:'gemini-4-neon'}},'模型标识不符'],
        [{model:'relay/gemini-4-carbon-2026'},'系列标识一致'],
    ]) {
        const modelRoute = startRoute('gemini-4-carbon');
        readRoute(modelRoute,data);
        assert.equal(routeSummary({modelRoute,status:'已完成'}).title,title);
    }
});
