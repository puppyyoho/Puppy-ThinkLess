// node tests/cache.mjs — synthetic fixtures only, no API key or model call.
import assert from 'node:assert/strict';
import {collect, normalize, prepare, readUsage} from '../core.js';
import {cacheReport} from '../insights.js';
import {snapshot} from '../history.js';

const vertex={usageMetadata:{promptTokenCount:50000,cachedContentTokenCount:42000,thoughtsTokenCount:87}};
const off={};
collect(vertex,off,1);
assert.equal(normalize().cacheStats,false);
assert.equal(snapshot(off,1).cache,undefined);
assert.equal(off.thoughts,87);

for (const frame of [
    vertex,
    {usage_metadata:{prompt_token_count:'50000',cached_content_token_count:'42000'}},
    {usage:{prompt_tokens:50000,prompt_tokens_details:{cached_tokens:42000}}},
    {response:{usage:{input_tokens:50000,input_tokens_details:{cached_tokens:42000,cache_write_tokens:900}}}},
    {usage:{prompt_cache_hit_tokens:42000,prompt_tokens:50000}},
    {...vertex,usage:{prompt_tokens:20,prompt_tokens_details:{cached_tokens:2}}},
]) {
    const r={cache:{}};
    await readUsage(Response.json(frame),r,()=>1);
    assert.deepEqual(r.cache,{input:50000,hit:42000});
    assert.equal(cacheReport(r.cache).rate,'84%');
    assert.match(cacheReport(r.cache).detail,/未命中 8,000/);
}

const stream={stream:true,cache:{}};
const events=[vertex,vertex,{usageMetadata:{cachedContentTokenCount:41000}},{usageMetadata:{thoughtsTokenCount:99}}];
const raw=events.map(f=>'data: '+JSON.stringify(f)+'\n\n').join('')+'data: [DONE]\n\n';
const original=new Response(raw);
await readUsage(original.clone(),stream,()=>1);
assert.equal(await original.text(),raw);
assert.deepEqual(snapshot(stream,1).cache,{input:50000,hit:41000});
assert.equal(stream.thoughts,99);

const parts = [{modality:'TEXT',tokenCount:21000},{modality:'IMAGE',tokenCount:'500'}];
const detailsOnly = {usageMetadata:{promptTokenCount:30563,cacheTokensDetails:parts}};
const detailed = {stream:true,cache:{}};
const body = [detailsOnly,detailsOnly,{usageMetadata:{thoughtsTokenCount:5}}]
    .map(frame=>'data: '+JSON.stringify(frame)+'\n\n').join('')+'data: [DONE]\n\n';
await readUsage(new Response(body),detailed,()=>1);
assert.deepEqual(detailed.cache,{input:30563,hit:21500,fromDetails:true});
assert.equal(cacheReport(detailed.cache).rate,'70.3%');
assert.match(cacheReport(snapshot(detailed,1).cache).label,/分项合计/);
collect({usageMetadata:{cachedContentTokenCount:0}},detailed,1);
collect(detailsOnly,detailed,1);
assert.deepEqual(detailed.cache,{input:30563,hit:0});
const snake={cache:{}};
collect({usage_metadata:{cache_tokens_details:[{modality:'TEXT',token_count:128}]}},snake,1);
assert.equal(snake.cache.hit,128);
for (const entries of [[],[null],[...parts,parts[0]],[parts[0],{modality:'IMAGE'}]]) {
    const row={cache:{}};
    collect({usageMetadata:{promptTokenCount:30563,promptTokensDetails:parts,cacheTokensDetails:entries}},row,1);
    assert.equal(row.cache.hit,undefined);
}

const absent={cache:{}};
collect({usage:{prompt_tokens:1000,prompt_tokens_details:{cache_write_tokens:400}}},absent,1);
assert.equal(cacheReport(absent.cache).label,'接口未返回命中量');
assert.equal(cacheReport(absent.cache,false).label,'等待回传');
for (const invalid of [null,-1,1.5,'','?']) {
    collect({usageMetadata:{cachedContentTokenCount:invalid}},absent,1);
    assert.equal(absent.cache.hit,undefined);
}
collect({usageMetadata:{cachedContentTokenCount:0}},absent,1);
assert.equal(cacheReport(absent.cache).rate,'0%');
assert.equal(cacheReport({hit:9}).label,'9 tokens');
for(const x of [{hit:9},{input:0,hit:0},{input:10,hit:11},{input:10}]) {
    assert.equal(cacheReport(x).rate,undefined);
    assert.doesNotMatch(cacheReport(x).detail,/未命中 -/);
}
assert.equal(cacheReport({input:100000,hit:1}).rate,'<0.1%');
assert.equal(cacheReport({input:123,hit:123}).rate,'100%');
assert.equal(cacheReport({input:25,hit:10}).rate,'40%');

const yaml={parse:JSON.parse,stringify:JSON.stringify};
for (const chat_completion_source of ['vertexai','custom']) for (const stream of [true,false])
for (const mode of ['off','low','soft','prompt','direct','preset']) for (const transport of ['standard','google']) {
    function build(cacheStats) {
        const d={model:'gemini-4-neon',chat_completion_source,stream,messages:[{role:'system',content:'场景分析'}]};
        prepare(d,normalize({cacheStats,mode,transport}),yaml);
        return d;
    }
    assert.deepEqual(build(true),build(false));
}
console.log('PASS: cache metadata, zero/missing, SSE snapshots, history, 48 identical request pairs');
