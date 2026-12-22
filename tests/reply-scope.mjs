import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EventEmitter } from 'node:events';
import { trackReplies } from '../reply-scope.js';
import { defaults, prepare, requestSettings } from '../core.js';

const path = '/api/backends/chat-completions/generate';
const post = (data,signal) => ({method:'POST',signal,body:JSON.stringify(data)});
function setup() {
    const events = new EventEmitter();
    const eventTypes = Object.fromEntries(['GENERATION_STARTED','GENERATE_AFTER_DATA','GENERATION_STOPPED','CHAT_CHANGED',
        'MESSAGE_RECEIVED','STREAM_TOKEN_RECEIVED','GENERATION_ENDED'].map(k=>[k,k]));
    const seen = [], calls = [];
    const host = {
        location:new URL('http://localhost:8000/'),
        fetch(url,init) {
            assert.equal(this,host);
            calls.push({url,init});
            return Promise.resolve(new Response('reply'));
        },
    };
    const ctx = {eventSource:events,eventTypes};
    const tracker = trackReplies(ctx,host,
        (data,signal,request,options)=>seen.push({data,signal,request,...options}),()=>seen.push('missed'));
    function reply(type='normal',stream=true) {
        const messages = [{role:'user',content:'chat'}];
        const data = {model:'pg-gemini-4-carbon',type,messages,stream,chat_completion_source:'custom'};
        events.emit('GENERATION_STARTED',type,{},false);
        events.emit('GENERATE_AFTER_DATA',{prompt:[...messages]},false);
        return data;
    }
    return {host,tracker,events,reply,seen,calls,ctx};
}

function foreground(type='normal',stream=true) {
    const env = setup();
    const {events,ctx} = env;
    const model = 'gemini-4-neon', custom_url = 'https://relay.example/v1';
    Object.assign(ctx,{mainApi:'openai',chatId:'a',chat:[],
        chatCompletionSettings:{chat_completion_source:'custom',custom_model:model,custom_url}});
    const event = {prompt:[{role:'system',content:'system'},null,{role:'user',content:[{type:'text',text:'chat'}]}]};
    events.emit('GENERATION_STARTED',type,{},false);
    events.emit('GENERATE_AFTER_DATA',event,false);
    if (stream) ctx.streamingProcessor = {type,messageId:0,abortController:new AbortController(),result:''};
    const data = {model,type,stream,custom_url,chat_completion_source:'custom',reasoning_effort:'high',
        messages:structuredClone(event.prompt.filter(Boolean))};
    return {...env,data,event,signal:ctx.streamingProcessor?.abortController.signal};
}

test('a full copy of the foreground prompt gets LOW and exactly one observation', async () => {
    for (const type of ['normal','continue','regenerate','swipe']) for (const stream of [true,false]) {
        const {host,tracker,data,event,signal,seen,events,ctx} = foreground(type,stream);
        data.messages[0] = {content:'system',role:'system'};
        assert.ok(tracker.claim(data));
        assert.equal(tracker.claim({...data,messages:event.prompt.filter(Boolean)}),false);
        const s = requestSettings(data,{...defaults,mode:'params'},JSON,'native');
        prepare(data,s,JSON);
        assert.equal(data.reasoning_effort,'low');
        assert.equal(JSON.parse(data.custom_include_body).reasoning_effort,'low');
        assert.ok(tracker.expect(data,signal));
        if (stream) await host.fetch(path,post(data,new AbortController().signal));
        assert.equal(seen.length,0);
        const request = host.fetch(path,post(data,signal));
        ctx.chat.push({mes:'reply'});
        events.emit('MESSAGE_RECEIVED',0,type);
        assert.equal(seen.length,1);
        assert.equal(seen[0].request,request);
        assert.equal(seen[0].passive,false);
    }
});

test('a summary, changed model or different endpoint cannot take the foreground turn', () => {
    const {data,ctx,tracker,event} = foreground();
    for (const change of [
        {type:'quiet'},{type:'impersonate'},{json_schema:{}},{model:'other'},
        {custom_url:'https://other.example'},{chat_completion_source:'openai'},{stream:false},
        {messages:[data.messages[0],{role:'user',content:'summarize'}]},
        {messages:data.messages.slice(1)},{messages:data.messages.toReversed()},
    ]) assert.equal(tracker.claim({...structuredClone(data),...change}),false);
    ctx.chatId = 'b';
    assert.equal(tracker.claim(data),false);
    ctx.chatId = 'a';
    event.prompt = structuredClone(data.messages);
    event.prompt.push({role:'user',content:'new foreground text'});
    assert.equal(tracker.claim(data),false);
    assert.ok(tracker.claim({...data,messages:structuredClone(event.prompt)}));
});

test('stopped, expired and aborted turns cannot be revived by copied prompts', t => {
    t.mock.method(globalThis,'setTimeout',()=>{});
    for (const action of ['GENERATION_STOPPED','CHAT_CHANGED','GENERATION_ENDED','abort']) {
        const {data,ctx,events,tracker} = foreground();
        if (action === 'abort') ctx.streamingProcessor.abortController.abort();
        else events.emit(action);
        assert.equal(tracker.claim(data),false);
    }
});

test('a missed ST request records only the final local reply and no fabricated usage', () => {
    const {ctx,events,seen,tracker,data} = foreground();
    assert.equal(tracker.claim({...data,messages:[{role:'user',content:'summary'}]}),false);
    ctx.chat.push({mes:'reply'});
    ctx.streamingProcessor.result='reply';
    events.emit('STREAM_TOKEN_RECEIVED','reply');
    events.emit('MESSAGE_RECEIVED',0,'quiet');
    assert.equal(seen.length,0);
    events.emit('MESSAGE_RECEIVED',0,'normal');
    events.emit('MESSAGE_RECEIVED',0,'normal');
    assert.equal(seen.length,1);
    assert.equal(seen[0].request,undefined);
    assert.equal(seen[0].passive,true);
    assert.equal(seen[0].local.text,'reply');
    assert.ok(seen[0].local.localAt >= 0);
    assert.equal(seen[0].data.chat_completion_source,'custom');
});

test('retry and background wrappers can change the URL, body and signal without taking over statistics', async () => {
    const {host,tracker,reply,seen,calls} = setup();
    for (const type of ['normal','regenerate','swipe','continue']) {
        const data = reply(type);
        const signal = new AbortController().signal;
        assert.equal(tracker.claim(data),true);
        const before = host.fetch;
        host.fetch = async function(url,init) {
            if (url !== path) return before.call(this,url,init);
            const body = JSON.parse(init.body);
            delete body.localId;
            const changed = post({generate:body},new AbortController().signal);
            await before.call(this,'/save-generate',changed);
            return before.call(this,'/save-generate',changed);
        };
        assert.ok(tracker.expect(data,signal));
        data.localId = 'temporary';
        const request = host.fetch(path,post(data,signal));
        assert.equal(await (await request).text(),'reply');
        assert.equal(seen.length,1);
        const entry = seen.pop();
        assert.equal(entry.data,data);
        assert.equal(entry.signal,signal);
        assert.equal(entry.request,request);
        assert.equal(calls.length,2);
        assert.equal(calls.at(-1).init.body.includes('temporary'),false);
        calls.length = 0;
    }
});

test('a side request cannot consume the pending reply even with the same model and type', async () => {
    const {host,tracker,reply,seen} = setup();
    const data = reply();
    const side = {...data,messages:[{role:'user',content:'summary'}]};
    const signal = new AbortController().signal;
    assert.equal(tracker.claim(side),false);
    assert.ok(tracker.claim(data));
    assert.ok(tracker.expect(data,signal));
    await host.fetch(path,post(side,signal));
    await host.fetch(path,post(data,new AbortController().signal));
    await host.fetch('https://example.invalid'+path,post(data,signal));
    await host.fetch('/other',post(data,signal));
    assert.equal(seen.length,0);
    await host.fetch(path,post(data,signal));
    await host.fetch(path,post(data,signal));
    assert.equal(seen.length,1);
});

test('non-streaming replies, stops and chat switches release the temporary observer', async () => {
    const {host,events,tracker,reply,seen} = setup();
    const original = host.fetch;
    for (const event of ['GENERATION_STOPPED','CHAT_CHANGED',null]) {
        const data = reply('normal',false);
        assert.ok(tracker.claim(data));
        assert.ok(tracker.expect(data));
        assert.notEqual(host.fetch,original);
        if (event) events.emit(event);
        await host.fetch(path,post(data));
        assert.equal(host.fetch,original);
        assert.equal(seen.length,event ? 0 : 1);
    }
    for (const type of ['quiet','impersonate']) assert.equal(tracker.claim(reply(type)),false);
    assert.equal(tracker.claim({...reply(),json_schema:{}}),false);
});

test('unmatched dispatch expires once and never claims the next request', async t => {
    const {host,tracker,reply,seen} = setup();
    const original = host.fetch;
    let expire;
    t.mock.method(globalThis,'setTimeout',(fn,ms)=>{ assert.equal(ms,30000); expire = fn; });
    const data = reply('normal',false);
    assert.ok(tracker.claim(data));
    assert.ok(tracker.expect(data));
    expire();
    assert.equal(host.fetch,original);
    await host.fetch(path,post(data));
    assert.deepEqual(seen,['missed']);
});

test('Extension polling sees its marker and repeated generations restore the transport before dispatch', async () => {
    const {host,tracker,reply,seen,calls} = setup();
    const original = host.fetch;
    const marker = '__test_fetch_marker__';
    let installs = 0;
    function poll() {
        if (host.fetch[marker]?.instanceId === 'test') return;
        installs++;
        const previous = host.fetch;
        function intercept(url,init) {
            assert.equal(host.fetch,intercept);
            const modified = JSON.parse(init.body);
            modified.messages.push({role:'system',content:'extra'});
            return previous.call(this,url,post(modified,new AbortController().signal));
        }
        intercept[marker] = {instanceId:'test',original:previous};
        host.fetch = intercept;
    }
    poll();
    const interceptor = host.fetch;
    for (let i=0; i<20; i++) {
        const data = reply();
        const signal = new AbortController().signal;
        assert.ok(tracker.claim(data));
        assert.ok(tracker.expect(data,signal));
        poll();
        const request = host.fetch(path,post(data,signal));
        assert.equal(seen.at(-1).request,request);
        assert.equal(seen.at(-1).signal,signal);
        assert.equal(await (await request).text(),'reply');
        assert.equal(host.fetch,interceptor);
        poll();
    }
    assert.equal(installs,1);
    assert.equal(calls.length,20);
    assert.equal(seen.length,20);
    assert.equal(host.fetch[marker].original,original);
});

test('a later extension retains ownership and a stale observer cannot claim twice', async () => {
    const {host,tracker,reply,seen} = setup();
    const data = reply();
    assert.ok(tracker.claim(data));
    assert.ok(tracker.expect(data));
    const wrapped = host.fetch;
    const other = host.fetch = (...args)=>wrapped.apply(host,args);
    await host.fetch(path,post(data));
    assert.equal(host.fetch,other);
    const next = reply();
    assert.ok(tracker.claim(next));
    assert.ok(tracker.expect(next));
    await wrapped.call(host,path,post(next));
    assert.equal(seen.length,1);
    await host.fetch(path,post(next));
    assert.equal(seen.length,2);
    assert.equal(host.fetch,other);
});

test('a guarded fetch accessor cannot become its own delegate', async () => {
    const {host,tracker,reply,seen} = setup();
    const initial = host.fetch;
    let delegate = initial;
    const outer = (...args)=>delegate.apply(host,args);
    Object.defineProperty(host,'fetch',{get:()=>outer,set:fn=>{delegate=fn;}});
    const data = reply();
    assert.ok(tracker.claim(data));
    assert.equal(tracker.expect(data),false);
    assert.equal(delegate,initial);
    assert.equal(await (await host.fetch(path,post(data))).text(),'reply');
    assert.equal(seen.length,0);
});
