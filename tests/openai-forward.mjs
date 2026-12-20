import assert from 'node:assert/strict';
import {normalize, prepare, routeOf, forwardingResult} from '../core.js';
import {editOpenAiPatch} from '../openai-patch.js';
import {createMemory} from '../profiles.js';
import {snapshot} from '../history.js';
import {routeText} from '../insights.js';

const yaml = {parse:JSON.parse,stringify:JSON.stringify};
// Run the packaged server edits against a minimal, offline ST handler.
const handler = [
    'const input = request.body;',
    'const requestBody = {model:input.model,messages:input.messages,stream:input.stream,max_tokens:input.max_tokens,...extra};',
    'if (input.chat_completion_source === CHAT_COMPLETION_SOURCES.CUSTOM) {',
    '    excludeKeysByYaml(requestBody, request.body.custom_exclude_body);',
    '}',
    'const config = {body:JSON.stringify(requestBody)};',
    'const fetchResponse = await fetch(endpointUrl, config);',
    'return JSON.parse(config.body);',
];
const original = [...handler];
editOpenAiPatch(handler);
const send = new Function('request','response','extra','ok',`
const CHAT_COMPLETION_SOURCES={CUSTOM:"custom",OPENAI:"openai"};
const endpointUrl = "mock";
const fetch = async () => ({ok});
function excludeKeysByYaml(obj,yaml) { for (const key of JSON.parse(yaml||'[]')) delete obj[key]; }
return (async()=>{ ${handler.join('\n')} })();`);
editOpenAiPatch(handler,true);
assert.deepEqual(handler,original);

const make = (source,model,stream=true) => ({model,stream,chat_completion_source:source,reasoning_effort:'high',
    messages:[{role:'user',content:'示例'}], max_tokens:23000});
async function run(input, cfg, extra={}, ok=true) {
    const headers = new Headers();
    const body = await send({body:input},{setHeader:(k,v)=>headers.set(k,v)}, {
        ...JSON.parse(input.custom_include_body || '{}'),...extra,
    },ok);
    assert.equal(body.puppy_openai,undefined);
    assert.equal(body.max_tokens,23000);
    assert.deepEqual(body.messages,input.messages);
    const row = {route:routeOf(input,cfg,yaml),openai:input.chat_completion_source==='openai',
        openaiMarked:!!input.puppy_openai,effort:input.puppy_openai?.effort};
    return {body,headers,row,result:forwardingResult(row,{ok,headers})};
}
let cases=0;
for (const source of ['openai','custom']) for (const transport of ['standard','google']) {
    const cfg=normalize({mode:'params',transport,openaiTransport:transport});
    for (const model of ['pg-gemini-4-neon','gemini-4-carbon','gemini-4-hydrogen','gemini-helium']) {
        for (const stream of [true,false]) {
            const d=make(source,model,stream);
            const before=structuredClone(d);
            prepare(d,cfg,yaml);
            const {row,headers,body,result}=await run(d,cfg);
            assert.equal(result,'sent');
            assert.deepEqual(body.messages,before.messages);
            assert.equal(body.stream,stream);
            const effort=model==='gemini-helium'?'minimal':'low';
            assert.equal(body.reasoning_effort,transport==='standard'?effort:undefined);
            assert.equal(body.extra_body?.google.thinking_config.thinking_level,transport==='google'?effort:undefined);
            assert.equal(forwardingResult({...row,openai:!row.openai},{headers,ok:true}),undefined);
            assert.equal(forwardingResult(row,{headers:new Headers(),ok:true}),undefined);
            assert.equal(forwardingResult({...row,openaiMarked:false},{headers,ok:true}),undefined);
            assert.equal(forwardingResult({...row,effort:'high'},{headers,ok:true}),undefined);
            assert.match(routeText(snapshot({...row,forwarded:true},1)),/后端已转发/);
            assert.equal((await run(d,cfg,{},false)).headers.has('X-Puppy-OpenAI-Forward'),false);
            const conflict=await run(d,cfg,{reasoning:{effort:'high'}});
            assert.equal(conflict.result,'skip');
            assert.equal(conflict.body.reasoning.effort,'high');
            assert.equal((await run(d,cfg,{model:'other'})).result,'skip');
            if (source==='custom') {
                const field=transport==='google'?'extra_body':'reasoning_effort';
                const excluded=await run({...d,custom_exclude_body:JSON.stringify([field])},cfg);
                assert.equal(excluded.body[field],undefined);
                assert.equal(excluded.headers.get('X-Puppy-OpenAI-Forward'),'custom/'+row.route+'/skip');
            }
            cases++;
        }
    }
    for(const mode of ['prompt','preset','off','observe']) {
        const d=make(source,'neon');
        prepare(d,{...cfg,mode},yaml);
        assert.equal(d.puppy_openai,undefined);
        assert.equal((await run(d,cfg)).headers.has('X-Puppy-OpenAI-Forward'),false);
    }
    for (const d of [make(source,'gpt-4o'),make('openrouter','neon'),make('vertexai','neon'),
        {...make('custom','neon'),custom_url:'https://openrouter.ai/api/v1'}]) {
        prepare(d,cfg,yaml);
        assert.equal(d.puppy_openai,undefined);
    }
}
const d={...make('custom','neon'),custom_include_body:'{"reasoning_effort":"high"}'};
prepare(d,normalize({mode:'params'}),yaml);
assert.equal(d.puppy_openai,undefined);
assert.equal(JSON.parse(d.custom_include_body).reasoning_effort,'high');
const memory=createMemory(normalize({independent:true}));
memory.select({id:'a'});
memory.view.openaiTransport='google';
memory.save();
memory.select({id:'b'});
assert.equal(memory.view.openaiTransport,'standard');
memory.select({id:'a'});
assert.equal(memory.view.openaiTransport,'google');
assert.equal(memory.view.transport,'standard');
console.log('PASS:',cases,'OpenAI/custom forwarding cases, fallback, conflicts and channel isolation');
