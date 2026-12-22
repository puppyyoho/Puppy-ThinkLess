import { test } from 'node:test';
import { EventEmitter } from 'node:events';
import assert from 'node:assert/strict';
import { trackReplies } from '../reply-scope.js';
import { tauriObserveOnly } from '../tauri.js';
import { defaults, prepare, readUsage, requestSettings, routeOf } from '../core.js';
import { backendMode } from '../native.js';

const params = {...defaults,mode:'params'};
const request = source => ({
    chat_completion_source:source, model:'pg-gemini-4-carbon', reasoning_effort:'high',
    stream:true, custom_include_body:'{"temperature":0.8}', custom_include_headers:'keep',
    ...(source === 'custom' && {custom_api_format:'openai_compat'}),
});

test('TT controls all three channels without ST version indicators or patch markers', () => {
    const cfg = {additional_parameters_by_source:{}};
    const doc = {getElementById:()=>({textContent:'TauriTavern 2.5.1'}),querySelector:()=>null};
    assert.equal(backendMode(cfg,doc),'unknown');
    const mode = backendMode(cfg,doc,true);
    assert.equal(mode,'tauri');
    assert.equal(backendMode({},null,true),mode);
    for (const [source,route] of [['custom','standard'],['openai','openai'],['vertexai','vertex']]) {
        const d = request(source);
        assert.equal(tauriObserveOnly(d),false);
        const s = requestSettings(d,params,JSON,mode);
        assert.equal(s.mode,'params');
        assert.equal(s.nativeForward,true);
        prepare(d,s,JSON);
        assert.equal(routeOf(d,s,JSON),route);
        assert.equal(d.reasoning_effort,'low');
        assert.equal(d.additional_parameters,undefined);
        assert.equal(d.custom_include_headers,'keep');
        assert.deepEqual(JSON.parse(d.custom_include_body),source === 'vertexai'
            ? {temperature:0.8} : {temperature:0.8,reasoning_effort:'low'});
        assert.equal(Object.keys(d).some(key=>key.startsWith('puppy_')),false);
    }
});

test('TT shallow overrides retain Google extras and stream options', () => {
    for (const source of ['custom','openai']) {
        const d = request(source);
        d.custom_include_body = JSON.stringify([{old:1,other:2},null,{old:3,
            extra_body:{google:{cached_content:'keep'},vendor:true},stream_options:{other:true}}]);
        const s = requestSettings(d,{...defaults,usage:true,transport:'google',openaiTransport:'google'},JSON,'tauri');
        prepare(d,s,JSON);
        assert.equal(d.reasoning_effort,undefined);
        assert.equal(routeOf(d,s,JSON),'google');
        const body = JSON.parse(d.custom_include_body);
        assert.deepEqual(body,{old:3,other:2,
            extra_body:{vendor:true,google:{cached_content:'keep',thinking_config:{
                thinking_level:'low',...(source === 'custom' && {include_thoughts:false})}}},
            stream_options:{other:true,...(source === 'custom' && {include_usage:true})}});
    }
});

test('TT preserves redirected, excluded and conflicting requests', () => {
    for (const source of ['custom','openai','vertexai']) {
        const vertex = source === 'vertexai';
        for (const [override,route] of [
            [{model:'unrelated'},'observe'],
            [{custom_include_body:'{"model":"other"}'},'observe'],
            [{custom_include_body:'invalid'},'observe'],
            [{custom_exclude_body:'[" messages ",null]'},'observe'],
            [{custom_exclude_body:vertex?'["generationConfig"]':'["reasoning_effort"]'},'skip'],
            [{custom_include_body:vertex?{generationConfig:{temperature:1}}:{reasoning_effort:'high'}},'skip'],
        ]) {
            const d = {...request(source),...override};
            const before = structuredClone(d);
            const s = requestSettings(d,params,JSON,'tauri');
            prepare(d,s,JSON);
            assert.deepEqual(d,before);
            assert.equal(routeOf(d,s,JSON),route);
        }
    }
});

test('TT Vertex Gemini 4 uses its LOW floor without changing Helium on OpenAI', () => {
    for (const source of ['vertexai','openai']) {
        const d = {...request(source),model:'gemini-4-helium'};
        prepare(d,requestSettings(d,params,JSON,'tauri'),JSON);
        assert.equal(d.reasoning_effort,source === 'vertexai' ? 'low' : 'minimal');
    }
    assert.equal(params.helium,'minimal');
});

const path = '/api/backends/chat-completions/generate';
function setup() {
    const events = new EventEmitter();
    const names = ['GENERATION_STARTED','GENERATION_STOPPED','CHAT_CHANGED','STREAM_TOKEN_RECEIVED','MESSAGE_RECEIVED','GENERATE_AFTER_DATA'];
    const ctx = {eventSource:events,eventTypes:Object.fromEntries(names.map(k=>[k,k])),
        mainApi:'openai',chatId:'story',chat:[],chatCompletionSettings:{chat_completion_source:'makersuite'}};
    const host = {__TAURITAVERN__:{},SillyTavern:{getContext:()=>ctx},
        location:{href:'tauri://localhost/index.html',origin:'tauri://localhost'},
        fetch:async () => new Response('data: {"candidates":[{"content":{"parts":[{"text":"正文"}]},"finishReason":"STOP"}]}\n\ndata: {"usageMetadata":{"thoughtsTokenCount":82,"candidatesTokenCount":204}}\n\ndata: [DONE]\n\n')};
    const seen = [];
    const tracker = trackReplies(ctx,host,(data,signal,request,options)=>seen.push({data,signal,request,...options}),
        ()=>assert.fail('unexpected timeout'),()=>ctx.enabled !== false);
    const emit = events.emit.bind(events);
    function begin(type='normal', dryRun=false) {
        const messages = [{role:'user',content:'prompt'}];
        emit('GENERATION_STARTED',type,{},dryRun);
        emit('GENERATE_AFTER_DATA',{prompt:messages},dryRun);
        ctx.streamingProcessor = {type,abortController:new AbortController(),messageId:0,result:'正文'};
        return {messages:[...messages],type,model:'gemini-4-carbon',chat_completion_source:'makersuite',stream:true};
    }
    function receive(type='normal') {
        ctx.chat[0] = {is_user:false,mes:'正文'};
        emit('STREAM_TOKEN_RECEIVED','正文');
        emit('MESSAGE_RECEIVED',0,type);
    }
    return {host,ctx,emit,begin,receive,seen,tracker};
}

test('TT streaming captures the provider trailer once, including on an app origin', async () => {
    const {host,ctx,tracker,begin,receive,seen} = setup();
    const data = begin();
    assert.equal(tauriObserveOnly(data),true);
    assert.equal(tauriObserveOnly({...data,chat_completion_source:'custom',custom_api_format:'gemini_generate_content'}),true);
    assert.equal(tauriObserveOnly({...data,chat_completion_source:'custom',custom_api_format:'openai_compat'}),false);
    assert.ok(tracker.claim(data));
    const signal = ctx.streamingProcessor.abortController.signal;
    const init = {method:'POST',body:JSON.stringify(data),signal};
    assert.ok(tracker.expect(data,signal));
    await host.fetch('tauri://other'+path,init);
    assert.equal(seen.length,0);
    const response = await host.fetch(path,init);
    receive();
    assert.equal(seen.length,1);
    const metrics = {stream:true,outputChars:0};
    await readUsage(response.clone(), metrics, ()=>1);
    assert.equal(metrics.thoughts,82);
    assert.equal(metrics.candidates,204);
    assert.equal(metrics.outputChars,2);
    assert.match(await response.text(),/正文/);
});

test('TT copied prompts can only be observed for the same turn and processor', async () => {
    const {host,ctx,tracker,begin,receive,seen} = setup();
    const data = structuredClone(begin());
    assert.equal(tracker.claim(data),false);
    assert.equal(tracker.copied({...data,messages:[{role:'user',content:'summary'}]}),false);
    assert.equal(tracker.copied({...data,type:'quiet'}),false);
    assert.equal(tracker.copied({...data,json_schema:{}}),false);
    assert.equal(tracker.copied(data),true);
    const signal = ctx.streamingProcessor.abortController.signal;
    assert.ok(tracker.expect(data,signal,true));
    const init = {method:'POST',body:JSON.stringify(data),signal};
    await host.fetch(path,{...init,signal:new AbortController().signal});
    assert.equal(seen.length,0);
    await host.fetch(path,init);
    receive();
    assert.equal(seen.length,1);
    assert.equal(seen[0].passive,true);
    assert.equal(tracker.copied(data),false);
});

test('TT missed fetch uses only the current reply and releases its observer', () => {
    const {ctx,host,begin,receive,tracker,seen,emit} = setup();
    const original = host.fetch;
    const data = begin();
    assert.ok(tracker.claim(data));
    assert.ok(tracker.expect(data,ctx.streamingProcessor.abortController.signal));
    emit('MESSAGE_RECEIVED',0,'quiet');
    receive();
    receive();
    assert.equal(host.fetch,original);
    assert.equal(seen.length,1);
    assert.equal(seen[0].local.text,'正文');
    assert.ok(seen[0].local.localAt >= 0);
    assert.equal(seen[0].passive,true);
    assert.equal(seen[0].request,undefined);
    ctx.chat[0].mes = '上文';
    begin('continue');
    ctx.streamingProcessor = null;
    ctx.chat[0].mes = '上文新段落';
    emit('MESSAGE_RECEIVED',0,'appendFinal');
    assert.equal(seen[1].data.type,'continue');
    assert.equal(seen[1].local.text,'新段落');
});

test('TT ignores aborted, changed, disabled, dry-run, tool and background traffic', () => {
    for (const name of ['GENERATION_STOPPED','CHAT_CHANGED','disabled','abort','dry','quiet','impersonate','schema','agent']) {
        const {ctx,emit,begin,receive,seen,tracker} = setup();
        const type = ['quiet','impersonate'].includes(name) ? name : 'normal';
        const data = begin(type,name === 'dry');
        if (name === 'disabled') ctx.enabled = false;
        if (name === 'abort') ctx.streamingProcessor.abortController.abort();
        if (name === 'schema') tracker.claim({...data,json_schema:{}});
        if (name === 'agent') {
            ctx.chat[0] = {mes:'正文',extra:{tauritavern:{agent:{runId:'run'}}}};
            emit('MESSAGE_RECEIVED',0,type);
        } else {
            emit(name);
            receive(type);
        }
        assert.deepEqual(seen,[],name);
    }
});
