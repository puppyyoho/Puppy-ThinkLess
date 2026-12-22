import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EventEmitter } from 'node:events';
import { trackReplies } from '../reply-scope.js';

const path = '/api/backends/chat-completions/generate';
const post = (data,signal) => ({method:'POST',signal,body:JSON.stringify(data)});
function setup() {
    const events = new EventEmitter();
    const eventTypes = Object.fromEntries(['GENERATION_STARTED','GENERATE_AFTER_DATA','GENERATION_STOPPED','CHAT_CHANGED'].map(k=>[k,k]));
    const seen = [], calls = [];
    const host = {
        location:new URL('http://localhost:8000/'),
        fetch(url,init) {
            assert.equal(this,host);
            calls.push({url,init});
            return Promise.resolve(new Response('reply'));
        },
    };
    const tracker = trackReplies({eventSource:events,eventTypes},host,
        (data,signal,request)=>seen.push({data,signal,request}),()=>seen.push('missed'));
    function reply(type='normal',stream=true) {
        const messages = [{role:'user',content:'chat'}];
        const data = {model:'pg-gemini-4-carbon',type,messages,stream,chat_completion_source:'custom'};
        events.emit('GENERATION_STARTED',type,{},false);
        events.emit('GENERATE_AFTER_DATA',{prompt:[...messages]},false);
        return data;
    }
    return {host,tracker,events,reply,seen,calls};
}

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

test('non-streaming replies reuse one observer and stopped or switched chats do not leak', async () => {
    const {host,events,tracker,reply,seen} = setup();
    let observer;
    for (const event of ['GENERATION_STOPPED','CHAT_CHANGED',null]) {
        const data = reply('normal',false);
        assert.ok(tracker.claim(data));
        assert.ok(tracker.expect(data));
        observer ??= host.fetch;
        assert.equal(host.fetch,observer);
        if (event) events.emit(event);
        await host.fetch(path,post(data));
        assert.equal(seen.length,event ? 0 : 1);
    }
    for (const type of ['quiet','impersonate']) assert.equal(tracker.claim(reply(type)),false);
    assert.equal(tracker.claim({...reply(),json_schema:{}}),false);
});

test('unmatched dispatch expires once and never claims the next request', async t => {
    const {host,tracker,reply,seen} = setup();
    let expire;
    t.mock.method(globalThis,'setTimeout',(fn,ms)=>{ assert.equal(ms,30000); expire = fn; });
    const data = reply('normal',false);
    assert.ok(tracker.claim(data));
    assert.ok(tracker.expect(data));
    expire();
    await host.fetch(path,post(data));
    assert.deepEqual(seen,['missed']);
});
