import assert from 'node:assert/strict';
import { normalize, prepare, countPreset, withPresetMinimum, inspectHints, requestSettings } from '../core.js';
import { createMemory, fingerprint } from '../profiles.js';
import { snapshot } from '../history.js';
import { advise } from '../advice.js';
import { fullReport, groups, presetCheck, strategy } from '../insights.js';
import { diagnosis } from '../reports.js';
import { locks, outlineNote, outlineOf } from '../locks.js';

const yaml={parse:JSON.parse,stringify:JSON.stringify};
const system=content=>({role:'system',content});
const template='<笔记>\nPhase 1\nStep 1\nPhase 2\nStep 2\n</笔记>';
const original=[system('保持原文风。'),system(template),{role:'user',content:'继续'},
    {role:'developer',content:[{type:'text',text:'保留正文。'}]}];
const before=structuredClone(original);
const text='PRIVATE <{{tag}}> 保留内容。创作记录至少 9000 字。另有 <story-record>。';
const custom=fingerprint(text);
const settings=normalize({mode:'low',composition:true,protection:'full',words:2400,
    lockLibrary:[{name:'私人版',id:custom,text}]});
assert.equal(settings.lock,'classic');
const make=(source='custom',messages=original)=>({model:'gemini-4-neon',type:'normal',messages,
    stream:true,max_tokens:18000,chat_completion_source:source});
const all=locks.map(([id])=>id).concat(custom);
for (const lock of all) for (const protection of ['normal','strong','full']) {
    const s={...settings,tagMode:'manual',tagName:'笔记',lock,protection};
    const d=make('vertexai',[system(template)]);
    prepare(d,s,yaml);
    assert.equal(withPresetMinimum(s,d.messages).outline?.length,4);
}
for (const source of ['custom','openai','openrouter','vertexai']) {
    for (const protection of ['normal','strong','full']) for (const mode of ['soft','low','direct','prompt','preset']) {
        const payloads=new Set();
        for (const lock of all) {
            const s={...settings,mode,protection,lock};
            const d=make(source);
            const off=make(source);
            prepare(off,{...s,composition:false},yaml);
            prepare(d,s,yaml);
            assert.deepEqual({...d,messages:null},{...off,messages:null});
            assert.deepEqual(d.messages[2],original[2]);
            assert.deepEqual(original,before);
            const footer=d.messages.at(-1).content[0].text;
            assert.match(footer,/<笔记>/);
            assert.ok(!footer.includes('{{tag}}'));
            if (lock===custom) assert.match(footer,/PRIVATE <笔记>/);
            if (lock==='focus') assert.match(footer,/once, in its assigned entry/);
            if (lock!=='classic') {
                assert.match(footer,/status="complete"/);
                assert.match(footer,/Close <\/笔记>/);
                assert.match(footer,/2400 字/);
                assert.doesNotMatch(footer,/软目标/);
            }
            payloads.add(footer);
            const after=withPresetMinimum(s,d.messages,d.type);
            assert.equal(after.words,2400);
            assert.equal(after.footerTag,'笔记');
            assert.equal(after.outline?.length,4);
            assert.ok(inspectHints(d.messages,after).sent);
            const once=structuredClone(d);
            prepare(d,s,yaml);
            assert.deepEqual(d,once);
        }
        assert.equal(payloads.size,5);
    }
}
for (const lock of all) {
    const s={...settings,lock,tagMode:'manual',tagName:'writer.notes'};
    const d=make('custom',[system('创作记录至少 3500 字。')]);
    prepare(d,s,yaml);
    assert.match(d.messages[0].content,/3500 字/);
    assert.match(d.messages[0].content,/<writer\.notes>/);
    for (const change of [{type:'continue'},{type:'quiet'},{type:'impersonate'},{model:'other'}]) {
        const req={...make(),...change};
        prepare(req,requestSettings(req,s,yaml) || {...s,mode:'off'},yaml);
        assert.doesNotMatch(JSON.stringify(req),/composition_session/);
    }
    for (const content of ['<composition_session>existing</composition_session>',template+' 创作记录 <memo>']) {
        const req=make('custom',[system(content)]);
        prepare(req,{...settings,lock},yaml);
        assert.doesNotMatch(JSON.stringify(req),/awaiting_record/);
    }
}
function measure(content) {
    const r={tagName:'笔记',words:5,protect:true,protection:'full',composition:true,lock:custom,
        outline:outlineOf(template),profileId:'a',route:'standard',mode:'low',stream:true};
    for (const ch of content) countPreset(r,ch);
    return snapshot(r,2);
}
const ok=measure(template);
const missing=measure(template.replace('Phase 2','正文足够长'));
assert.equal(ok.foundHeadings,4);
assert.equal(missing.foundHeadings,2);
assert.ok(fullReport(ok,'已完成').passed);
assert.ok(!fullReport(missing,'已完成').passed);
assert.match(presetCheck(missing,true),/2\/4/);
assert.equal(outlineNote(ok),'');
assert.equal(outlineOf(template+' 可选'),undefined);
assert.equal(groups([ok,missing])[0].pass,1);
assert.doesNotMatch(JSON.stringify(ok)+diagnosis(ok)+strategy(ok),/PRIVATE|私人版|笔记|phase1|step1/);
const memory=createMemory(settings);
memory.toggle(true);
memory.select({id:'one'});
memory.view.lock=custom;
memory.save();
assert.equal(memory.resolve({id:'two'}).lock,'classic');
assert.equal(memory.resolve({id:'one'}).lock,custom);
const samples=(lock,thoughts,first)=>[0,1,2].map(()=>({...ok,lock,thoughts,first}));
const profile={id:'a'};
const fast=samples('start',100,1), light=samples('focus',0,4);
assert.equal(advise([...fast,...light],profile)[0].thoughts,0);
assert.equal(advise([...fast,...samples('focus',undefined,4)],profile)[0].first,1);
assert.equal(advise([...fast,...light.map((r,i)=>i?r:{...r,foundHeadings:2})],profile)[0].first,1);
assert.equal(advise([...fast,...light.map(r=>({...r,lockSkipped:true}))],profile).length,1);
assert.equal(groups([...fast,...light]).length,2);
console.log('PASS: five lock variants, 300 request combinations, templates, ordered headings, profiles, privacy and ranking');
