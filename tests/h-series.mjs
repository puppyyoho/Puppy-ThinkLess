import assert from 'node:assert/strict';
import { normalize, modelFamily, effortFor, prepare, requestSettings, routeOf, vertexConfirmed,
    inspectHints, compositionEnabled, countPreset, compare } from '../core.js';
import { createMemory } from '../profiles.js';
import { groups, routeText } from '../insights.js';
import { diagnosis } from '../reports.js';
import { snapshot } from '../history.js';

const yaml={parse:JSON.parse,stringify:JSON.stringify};
const content=[{role:'system',content:'创作记录 <story-record> 按模板展开。'},
    {role:'user',content:'写一封信。'},{role:'developer',content:'保留语气。'}];
const make=(model,source='custom')=>({model,chat_completion_source:source,stream:true,
    messages:structuredClone(content),include_reasoning:true,max_tokens:20000});
const opts=normalize({mode:'params',preserve:false,protection:'full',composition:true,usage:true});
assert.equal(opts.helium,'minimal');
assert.equal(normalize({...opts,helium:'none'}).helium,'minimal');
assert.equal(modelFamily('relay/gemini-4-hydrogen:online'),'Hydrogen');
assert.equal(modelFamily('[渠道]GEMINI-HELIUM-最新'),'Helium');
assert.equal(modelFamily('pg4h'),undefined);
assert.equal(modelFamily('helium/proxy/gemini-4-carbon'),'Carbon');
assert.equal(modelFamily('neon/gemini-helium'),'Helium');
assert.equal(modelFamily('helium-proxy/GEMINI-4-HYDROGEN'),'Hydrogen');
assert.equal(effortFor('unknown',opts),'low');
let cases=0;
for (const model of ['gemini-4-neon','gemini-4-carbon','gemini-4-hydrogen','gemini-helium']) {
    for (const helium of ['minimal','low']) for (const stream of [true,false]) {
        const expected=model==='gemini-helium'?helium:'low';
        for (const [source,route] of [['openai','openai'],['vertexai','vertex'],['openrouter','openrouter'],
            ['custom','standard'],['custom','google'],['custom','openrouter']]) {
            const req={...make(model,source),stream};
            if (route==='openrouter' && source==='custom') req.custom_url='https://openrouter.ai/api/v1';
            const cfg={...opts,helium,transport:route==='google'?'google':'standard'};
            const before=structuredClone(cfg);
            const view=requestSettings(req,cfg,yaml);
            assert.equal(view.protection,'check');
            assert.ok(view.preserve && !view.usage && !compositionEnabled(view));
            const messages=req.messages;
            prepare(req,cfg,yaml);
            assert.equal(routeOf(req,view,yaml),route);
            assert.deepEqual(cfg,before);
            assert.equal(req.messages,messages);
            assert.deepEqual(messages,content);
            assert.equal(req.max_tokens,20000);
            assert.ok(!inspectHints(messages,view).hint);
            assert.equal(req.include_reasoning,true);
            if (source==='custom') {
                const body=JSON.parse(req.custom_include_body);
                if (route==='google') assert.deepEqual(body,{extra_body:{google:{thinking_config:{thinking_level:expected}}}});
                if (route==='openrouter') assert.deepEqual(body,{reasoning:{effort:expected}});
                if (route==='standard') assert.deepEqual(body,{reasoning_effort:expected});
                if (route!=='standard') assert.ok(!req.reasoning_effort);
            } else assert.equal(req.reasoning_effort,source==='vertexai' && expected==='minimal' ? 'min' : expected);
            const once=structuredClone(req);
            prepare(req,cfg,yaml);
            assert.deepEqual(req,once);
            assert.equal(routeOf(req,cfg,yaml),route);
            if (source==='vertexai') {
                const row={route,effort:expected};
                const headers=new Headers({'X-Puppy-Vertex-Thinking':expected.toUpperCase()});
                assert.ok(vertexConfirmed(row,{ok:true,headers}));
                assert.equal(vertexConfirmed(row,{ok:false,headers}),false);
                assert.equal(vertexConfirmed(row,{ok:true,headers:new Headers()}),false);
                assert.equal(vertexConfirmed({...row,route:'standard'},{ok:true,headers}),false);
                assert.equal(vertexConfirmed({...row,effort:expected==='low'?'minimal':'low'},{ok:true,headers}),false);
            }
            cases++;
        }
    }
}
for (const legacy of [true,false]) {
    const menu={querySelector:selector=>selector.includes('Gemini 3.7') || !legacy};
    const d=make('gemini-helium','vertexai');
    prepare(d,opts,yaml,undefined,menu);
    assert.equal(d.reasoning_effort,legacy?'minimal':'min');
    assert.equal(routeOf(d,opts,yaml),'vertex');
    assert.equal(routeOf({...d,model:'gemini-4-hydrogen'},opts,yaml),'skip');
    assert.equal(vertexConfirmed({route:'vertex',effort:'minimal'},new Response()),false);
}
for (const mode of ['low','soft','direct','preset','prompt','off']) {
    const cfg=normalize({mode,composition:true,tagMode:'manual',protection:'full',words:2000});
    const h=make('gemini-helium'), n=make('gemini-4-neon');
    prepare(h,cfg,yaml);
    prepare(n,cfg,yaml);
    assert.deepEqual(h.messages,n.messages);
    if (['off','preset','prompt'].includes(mode)) assert.ok(!h.reasoning_effort);
    else assert.equal(h.reasoning_effort,'minimal');
    if (mode==='off') assert.deepEqual(h,make('gemini-helium'));
}
const unknown=make('other');
assert.equal(requestSettings(unknown,opts,yaml).mode,'observe');
const conflict={...make('gemini-helium'),custom_include_body:'{"reasoning":{"max_tokens":200}}'};
const before=structuredClone(conflict);
prepare(conflict,opts,yaml);
assert.deepEqual(conflict,before);
assert.equal(routeOf(conflict,opts,yaml),'skip');
const mem=createMemory(normalize({mode:'soft',composition:true,protection:'full',usage:true}));
mem.toggle(true);
mem.select({id:'A'});
Object.assign(mem.view,{mode:'params',helium:'low'});
mem.save();
const current=mem.resolve({id:'A'});
assert.equal(current.helium,'low');
assert.equal(mem.resolve({id:'B'}).helium,'minimal');
const live=requestSettings(make('gemini-helium'),current,yaml);
assert.equal(current.protection,'full');
assert.ok(current.composition && current.usage && !live.composition && !live.usage);
const r={...live,route:'vertex',vertex:true,effort:'minimal',family:'Helium',stream:true,forwarded:true};
countPreset(r,'<story-record>三百字</story-record>不计');
assert.equal(r.chars,3);
assert.ok(r.closed);
const row=snapshot(r,3);
assert.match(diagnosis(row),/Helium/);
assert.match(diagnosis(row),/纯参数压制/);
assert.match(routeText(row),/MINIMAL · 后端已转发/);
assert.match(routeText({...row,forwarded:false}),/转发未确认/);
assert.doesNotMatch(diagnosis(row),/LOW|三百字/);
assert.equal(groups([row,{...row,effort:'low'}]).length,2);
assert.doesNotMatch(compare({mode:'params',stream:true},true),/开启/);
console.log('PASS:',cases,'effort/transport cases, pure parameters, original modes, isolation, metrics and confirmation');
