import assert from 'node:assert/strict';
import { normalize, prepare, routeOf, tagCandidates, withPresetMinimum, inspectHints } from '../core.js';
import { createMemory, profileFor } from '../profiles.js';
import { vertexPrefixPlan } from '../vertex-prefix.js';

const system = content=>({role:'system',content});
const cfg = {
    chat_completion_source:'vertexai', vertexai_model:'gemini-4-carbon',
    preset_settings_openai:'Test', new_chat_prompt:'[Start chat]',
    prompts:['<story-record>', 'Phase 1\nStep 1 · {{user}}', 'Step 2 · {{char}}',
        '</story-record>', '按预设格式写作。', '从正文之前的栏目开始。'].map((content,i)=>({
        identifier:'p'+i, ...system(content), system_prompt:false, injection_position:0,
    })),
};
cfg.prompt_order = [{character_id:100001,order:[
    {identifier:'chatHistory',enabled:true}, {identifier:'unused',enabled:false},
    ...cfg.prompts.map(p=>({identifier:p.identifier,enabled:true})),
]}];
const ctx={chatCompletionSettings:cfg,name1:'Rae',name2:'Lou'};
const make = ()=>({
    type:'normal', model:cfg.vertexai_model, chat_completion_source:'vertexai',
    max_tokens:16000, stream:true, messages:[
        system('创作记录 <story-record>'), system(cfg.new_chat_prompt),
        {role:'assistant',content:'<story-record>旧记录</story-record>原文'},
        {role:'user',content:'继续'},
        ...cfg.prompts.map(p=>system(p.content.replace('{{user}}',ctx.name1).replace('{{char}}',ctx.name2))),
    ],
});
const yaml={parse:JSON.parse,stringify:JSON.stringify};
const original=structuredClone(ctx);
const on=normalize({vertexPrefix:true,mode:'soft',composition:true,protection:'full',budget:128});
const off={...on,vertexPrefix:false};
assert.equal(normalize().vertexPrefix,false);
assert.equal(normalize({vertexPrefix:'false'}).vertexPrefix,false);
for (const mode of ['soft','prompt','low','direct','preset']) for (const type of ['normal','swipe','regenerate']) {
    const config={...on,mode};
    const d={...make(),type}, source=d.messages, baseline=structuredClone(d);
    prepare(baseline,{...off,mode},yaml,undefined,ctx);
    const note=prepare(d,config,yaml,undefined,ctx);
    assert.match(note,/已前置固定模板 4 条/);
    const expected=baseline.messages;
    assert.deepEqual(d,{...baseline,messages:[expected[0],...expected.slice(4,8),...expected.slice(1,4),...expected.slice(8)]});
    assert.deepEqual(source,make().messages);
    assert.equal(routeOf(d,config,yaml),routeOf(baseline,config,yaml));
    assert.deepEqual(tagCandidates(d.messages,true),['story-record']);
    assert.equal(inspectHints(d.messages,withPresetMinimum(config,d.messages,type)).footerSent,true);
    assert.match(d.messages.at(-1).content,/composition_session/);
    assert.equal(vertexPrefixPlan(d,ctx),undefined);
}
assert.deepEqual(ctx,original);
for (const change of [
    d=>d.type='quiet', d=>d.type='continue', d=>d.type='impersonate', d=>d.json_schema={},
    d=>d.chat_completion_source='custom', d=>d.chat_completion_source='openrouter',
    d=>d.model='another-model', d=>d.use_sysprompt=true,
    d=>d.messages[4].content='Changed by another extension',
    d=>d.messages[5].content='other', d=>d.messages[5].name='example_assistant',
    d=>d.messages[6].role='tool', d=>d.messages[4].role='user',
    d=>d.messages[1].content='missing', d=>d.messages.unshift(system(cfg.new_chat_prompt)),
    d=>d.messages.splice(7,1), d=>d.messages.splice(8),
    (_,c)=>c.prompts[1].injection_position=1, (_,c)=>c.prompts[1].marker=true,
    (_,c)=>c.prompts[1].system_prompt=true, (_,c)=>c.squash_system_messages=true,
    (_,c)=>c.prompt_order[0].order[2].enabled=false, (_,c)=>delete c.prompt_order,
    (d,c)=>d.messages[5].content=c.prompts[1].content='Phase 1 {{time}}',
    (d,c)=>d.messages[7].content=c.prompts[3].content='</wrong>',
    (d,c)=>d.messages[6].content=c.prompts[2].content='<composition_session>',
]) {
    const c=structuredClone(ctx), d=make();
    change(d,c.chatCompletionSettings);
    const baseline=structuredClone(d);
    prepare(baseline,off,yaml,undefined,c);
    prepare(d,on,yaml,undefined,c);
    assert.deepEqual(d,baseline,String(change));
}
const unchanged=make();
prepare(unchanged,{...on,mode:'off'},yaml,undefined,ctx);
assert.deepEqual(unchanged,make());
const base=normalize({independent:true});
const memory=createMemory(base), profile=profileFor(ctx);
memory.select(profile);
memory.view.vertexPrefix=true;
memory.save();
assert.equal(memory.resolve(profile).vertexPrefix,true);
assert.equal(memory.resolve(profileFor(ctx,{model:'gemini-4-neon'})).vertexPrefix,false);
assert.equal(base.vertexPrefix,false);
assert.doesNotMatch(JSON.stringify(base),/Phase 1|Rae|Lou/);
console.log('PASS: Vertex-only template placement, opt-in profiles, output guards, fallback and preset immutability');
