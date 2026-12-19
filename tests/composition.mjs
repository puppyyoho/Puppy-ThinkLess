import assert from 'node:assert/strict';
import { normalize, prepare, inspectHints, withPresetMinimum, tagCandidates } from '../core.js';
import { createMemory } from '../profiles.js';
import { groups } from '../insights.js';

const yaml = {parse:JSON.parse,stringify:JSON.stringify};
const request = (messages,source='custom')=>({messages,model:'pg-gemini-4-neon',stream:true,chat_completion_source:source});
const system = content=>({role:'system',content});
const template = '<创作笔记>\nPhase 1\nStep 1\nPhase 2\nStep 2\n</创作笔记>';
const examples = [{role:'user',content:'创作记录 <user-note>'},{role:'assistant',content:'<story-record>'},
    {role:'system',name:'example_assistant',content:'<剧情分析>'}];
const originals = [system(template),{role:'developer',content:[{type:'text',text:'保持文风。'},{type:'image_url',image_url:{url:'stub'}}]},...examples];
const untouched = structuredClone(originals);
const settings = normalize({composition:true,mode:'soft',protection:'full',budget:128});
assert.deepEqual(tagCandidates(originals,true),['创作笔记']);
for (const source of ['custom','vertexai','openrouter']) for (const mode of ['soft','direct','low','prompt','preset']) {
    for (const protection of ['normal','strong','full']) {
        const s = {...settings,mode,protection};
        const req = request(originals,source);
        const off = request(originals,source);
        prepare(off,{...s,composition:false},yaml);
        assert.match(prepare(req,s,yaml),/内置思维链锁 <创作笔记>/);
        assert.deepEqual({...req,messages:[]},{...off,messages:[]});
        assert.deepEqual(originals,untouched);
        assert.deepEqual(req.messages.slice(2),examples);
        assert.deepEqual(req.messages[1].content[1],originals[1].content[1]);
        const text = req.messages[1].content[0].text;
        assert.match(text,/name="创作笔记" status="pending" scope="full"/);
        assert.match(text,/Continue directly with <创作笔记>\./);
        assert.match(text,/name="narrative" status="awaiting_record"/);
        assert.ok(text.endsWith('before proceeding to the narrative.'));
        assert.doesNotMatch(text,/story-record/);
        const after = withPresetMinimum(s,req.messages);
        if (protection==='full') assert.equal(after.sections,2);
        assert.equal(inspectHints(req.messages,after).sent,true);
        assert.equal(inspectHints(req.messages,after).footerSent,true);
        assert.equal(inspectHints([req.messages[0]],after).footerSent,false);
        const first = structuredClone(req);
        prepare(req,s,yaml);
        assert.deepEqual(req,first);
    }
}
for (const variant of [{composition:false},{mode:'off'},{protection:'check'},{preserve:false}]) {
    const req=request(originals);
    prepare(req,{...settings,...variant},yaml);
    assert.doesNotMatch(JSON.stringify(req),/composition_session/);
}
const many = [system('创作记录 <memo>；剧情分析 <notes>')];
for (const [messages,reason] of [[many,'多个候选'],[examples,'未识别标签'],[[system('普通要求')],'未识别标签']]) {
    const req=request(messages);
    assert.ok(prepare(req,settings,yaml).includes(reason));
    assert.doesNotMatch(JSON.stringify(req),/composition_session/);
}
const manual={...settings,words:0,tagMode:'manual',tagName:'Plot.记录'};
const existing = request([system('<composition_session>\n<document name="other"/>\n</composition_session>')]);
assert.match(prepare(existing,manual,yaml),/预设已有创作底部/);
assert.equal(existing.messages[0].content.match(/<composition_session>/g).length,1);
for (const messages of [many,[system('无标签')],[{role:'user',content:'本轮消息'}]]) {
    const req=request(messages);
    prepare(req,manual,yaml);
    assert.match(req.messages[0].content,/Continue directly with <Plot\.记录>\./);
    const once=structuredClone(req);
    prepare(req,manual,yaml);
    assert.deepEqual(req,once);
}
for (const type of ['continue','quiet','impersonate']) {
    const req={...request(many),type};
    assert.match(prepare(req,manual,yaml),/已跳过思维链锁/);
    assert.doesNotMatch(JSON.stringify(req),/composition_session/);
}
const memory=createMemory(normalize());
memory.toggle(true);
memory.select({id:'one'});
memory.view.composition=true;
memory.save();
assert.equal(memory.resolve({id:'one'}).composition,true);
assert.equal(memory.resolve({id:'two'}).composition,false);
assert.equal(groups([{composition:true},{composition:false}]).length,2);
console.log('PASS: composition placement, automatic and manual tags, duplicate prevention, parameter parity and profile isolation');
