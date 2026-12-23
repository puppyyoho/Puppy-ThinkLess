import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readUsage, compare, fragmentEstimate } from '../core.js';
import { snapshot } from '../history.js';
import { battleReport } from '../battle.js';
import { diagnosis } from '../reports.js';
import { fileFacts } from '../backfill.js';

const native = n => ({usageMetadata:{thoughtsTokenCount:n}});
const compat = n => ({usage:{completion_tokens:9683,completion_tokens_details:{reasoning_tokens:n}}});
async function replay(frames) {
    const r = {stream:true,headersAt:38.07,target:0,mode:'soft',words:3500,protect:true,
        tagMode:'manual',tagName:'story-record',outputChars:0};
    const chunks = [{choices:[{delta:{content:'<story-record>'+'甲'.repeat(4959)+'</story-record>正文'}}]},...frames];
    const text = chunks.map(frame=>'data: '+JSON.stringify(frame)+'\n\n').join('')+'data: [DONE]\n\n';
    const response = new Response(text);
    await readUsage(response.clone(),r,()=>38.34);
    assert.equal(await response.text(),text);
    return r;
}

test('native zero wins in either arrival order and only diagnostics show both counters', async () => {
    for (const frames of [[{...native(0),...compat(3047)}],[native(0),compat(3047)],[compat(3047),native(0)]]) {
        const r = await replay(frames);
        assert.equal(r.thoughts,0);
        assert.equal(r.total,9683);
        assert.equal(compare(r,true),'恰好达到目标');
        const saved = JSON.parse(JSON.stringify(snapshot(r,108.87)));
        assert.equal(saved.chars,4959);
        assert.equal(saved.first,38.34);
        assert.equal(saved.headersAt,38.07);
        const battle = battleReport(saved);
        assert.equal(battle.title,'双重达标');
        assert.match(battle.text,/PVP/);
        assert.match(battle.text,/38\.07 秒/);
        assert.match(battle.text,/0 tokens/);
        assert.doesNotMatch(battle.text,/3047|冲突/);
        assert.match(diagnosis(saved),/谷歌原生 0 · 兼容接口 3047/);
    }
});

test('real nonzero counters stay nonzero, repeated frames replace rather than add', async () => {
    for (const frames of [[compat(3047),compat(3047)],[native(3047),compat(0)],
        [compat(0),{response:{usage_metadata:{thoughts_token_count:'3047'}}}],
        [{interaction:{usage:{total_thought_tokens:3047}}}]]) {
        assert.equal((await replay(frames)).thoughts,3047);
    }
    assert.equal((await replay([compat(3047),compat(0)])).thoughts,0);
    assert.equal((await replay([native(17),native(0)])).thoughts,0);
    assert.equal((await replay([native(-1),compat(11)])).thoughts,11);
    assert.equal((await replay([{usage:{completion_tokens:9683}}])).thoughts,undefined);
});

test('a retry starts fresh, discards old trailers and keeps identifiers out of history', async () => {
    for (const identify of [id=>({id}),id=>({responseId:id}),id=>({response:{id}}),id=>({interaction:{id}})]) {
        const old = {...identify('private-old'),...native(0),...compat(3047)};
        const next = identify('private-new');
        const r = await replay([{...identify('private-old'),choices:[{delta:{reasoning_content:'片段'}}]},
            {usageMetadata:{candidatesTokenCount:44}},old,{...next,usage:{completion_tokens:420}},old]);
        assert.equal(r.thoughts,undefined);
        assert.equal(r.nativeThoughts,undefined);
        assert.equal(r.compatThoughts,undefined);
        assert.equal(r.candidates,undefined);
        assert.equal(fragmentEstimate(r),undefined);
        assert.equal(r.total,420);
        const saved = snapshot(r,109);
        assert.doesNotMatch(JSON.stringify(saved)+diagnosis(saved),/private-|3047|片段原文/);
        const fresh = await replay([old,next,compat(123),old]);
        assert.equal(fresh.thoughts,123);
        assert.equal(fresh.nativeThoughts,undefined);
    }
});

test('nonstreaming replies and journal imports follow the same priority', async () => {
    const extra = {usage:{...compat(3047).usage,usage_metadata:{thoughts_token_count:0}}};
    const r = {stream:false};
    await readUsage(Response.json(extra),r,()=>1);
    assert.equal(r.thoughts,0);
    assert.equal(r.compatThoughts,3047);
    const archive = fileFacts();
    archive.add({is_user:false,mes:'正文',send_date:1700000000000,gen_started:1700000000000,extra});
    assert.deepEqual(archive.result().points[0].slice(-2),[0,9683]);
});
