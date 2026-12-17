// node tests/release.mjs (Node 22+). JSON is the YAML subset used by these fixtures.
import assert from 'node:assert/strict';
import {normalize, prepare, routeOf, withPresetMinimum, collect, readUsage, modelFamily, matches} from '../core.js';
import {snapshot} from '../history.js';
import {groups, presetCheck, scan, reviewPreset, fullReport} from '../insights.js';

const yaml = { parse: JSON.parse, stringify: JSON.stringify };
for (const saved of [{}, {monitor:null}, {monitor:undefined}, {monitor:true}]) {
    const settings = normalize(saved);
    assert.equal(settings.monitor, true);
    assert.equal(settings.usage, false);
    assert.equal(settings.resume, false);
}
assert.equal(normalize({monitor:false}).monitor, false);
const prompt = '保留创作记录 <story-record> 至少 2400 字。正文至少 5000 字。反复检查。重新规划。禁止删段。';
const messages = [{role:'system',content:prompt},{role:'user',content:'这是测试数据，不应出现在统计里'}];
const make = () => ({model:'pg-gemini-4-carbon',chat_completion_source:'custom',stream:true,messages:structuredClone(messages),
    max_tokens:8000,reasoning_effort:'high', custom_include_body:'{"x":3,"extra_body":{"google":{"foo":true}}}'});
for (const [model, family] of [
    ['neon','Neon'], ['4Neon','Neon'], ['relay/NEONpreview','Neon'],
    ['[中转]Gemini4Neon-最新','Neon'], ['pg-gemini-4-neon','Neon'],
    ['carbon','Carbon'], ['4Carbon','Carbon'], ['relay/CARBONpreview','Carbon'],
    ['[中转]Gemini4Carbon-最新','Carbon'], ['pg-gemini-4-carbon','Carbon'],
    ['neon-proxy/CarbonPro','Carbon'], ['carbon-proxy/NeonPro','Neon'],
    ['gemini-4-carbon/neon','Carbon'], ['gemini-4-neon/carbon','Neon'],
]) {
    assert.equal(modelFamily(model),family);
    assert.ok(matches({...make(),model}, normalize()));
    assert.ok(!matches({...make(),model,chat_completion_source:'openai'}, normalize()));
    const d = {...make(),model};
    prepare(d,normalize(),yaml);
    assert.equal(d.model,model);
    assert.equal(JSON.parse(d.custom_include_body).reasoning_effort,'low');
}
for (const model of ['pg4n','pg4c','other-model']) {
    const d = {...make(),model};
    assert.ok(!matches(d, normalize()));
    prepare(d,normalize(),yaml);
    assert.deepEqual(d,{...make(),model});
}
assert.equal(modelFamily('neon-proxy/gemini-4-carbon'),'Carbon');
assert.equal(modelFamily('4carbon'),'Carbon');
assert.ok(matches({...make(),model:'custom-name'},normalize({alias:'Custom-Name'})));
for (const mode of ['off','low','soft','direct','prompt','preset']) for (const transport of ['standard','google']) {
    for (const vertex of [false,true]) for (const model of ['gemini-4-neon','gemini-4-carbon']) {
        const s=normalize({mode,transport,usage:true});
        const d={...make(),model,chat_completion_source:vertex?'vertexai':'custom'};
        const old=structuredClone(d), shared=d.messages;
        prepare(d,s,yaml);
        assert.deepEqual(shared,messages);
        assert.equal(d.max_tokens,old.max_tokens);
        assert.deepEqual(d.messages[1],messages[1]);
        assert.ok(d.messages[0].content.startsWith(prompt));
        if (mode==='off') { assert.deepEqual(d,old); continue; }
        const body=JSON.parse(d.custom_include_body);
        assert.equal(body.x,3);
        assert.equal(body.extra_body.google.foo,true);
        assert.match(d.messages[0].content.slice(prompt.length),/2400/);
        if (mode==='direct') assert.match(d.messages[0].content,/直接从预设/);
        if (mode==='prompt' || mode==='preset') assert.equal(d.reasoning_effort,'high');
        else if (vertex) assert.ok(d.puppy_neon_low && d.reasoning_effort==='low');
        else if (transport==='google') {
            assert.ok(!('reasoning_effort' in d) && !('reasoning_effort' in body));
            assert.deepEqual(body.extra_body.google.thinking_config,{thinking_level:'low',include_thoughts:false});
        } else assert.equal(body.reasoning_effort,'low');
        assert.equal(routeOf(d,s,yaml),['prompt','preset'].includes(mode)?'prompt':vertex?'vertex':transport);
        const once=structuredClone(d);
        prepare(d,s,yaml);
        assert.deepEqual(d,once);
    }
}
const direct=normalize({mode:'direct',transport:'google'});
assert.equal(withPresetMinimum(direct,messages).words,2400);
assert.equal(withPresetMinimum(direct,[{role:'system',content:'剧情分析。正文至少 4000 字'}]).words,1500);
for (const object of [{extra_body:{google:{thinking_config:{thinking_level:'high'}}}},{reasoning_effort:'high'},{thinking:{}},{extra_body:'bad'}]) {
    const d={...make(),custom_include_body:JSON.stringify(object)};
    prepare(d,direct,yaml);
    assert.equal(routeOf(d,direct,yaml),'skip');
    assert.deepEqual(JSON.parse(d.custom_include_body),object);
}
for(const transport of ['standard','google']) {
    const d={...make(),custom_exclude_body:'["extra_body","reasoning_effort"]'};
    const s={...direct,transport};
    prepare(d,s,yaml);
    assert.equal(routeOf(d,s,yaml),'skip');
}
const broken={...make(),custom_include_body:'['}, copy=structuredClone(broken);
prepare(broken,direct,yaml);assert.deepEqual(broken,copy);
const report=scan(messages);
assert.match(report,/多轮自检/);
assert.match(report,/重复规划/);
assert.doesNotMatch(scan([{role:'user',content:prompt}]),/自检/);

const reviewInput = [
    {role:'system',content:'写作要求\r\n创作记录 <story-record> ５００～８００ 字。正文至少 5000 字。'},
    {role:'user',content:'反复检查私密对话'},
    {role:'assistant',content:'反复检查历史消息'},
    {role:'developer',content:[{text:'无需反复检查。'}, {text:'注意\n剧情分析尽量简短。反复检查称谓。'}]},
];
const originalReview=structuredClone(reviewInput);
for (const protection of ['check','normal','strong','full']) {
    const settings=normalize({protection,words:2000});
    const {findings,effective}=reviewPreset(reviewInput,settings);
    assert.deepEqual(effective,withPresetMinimum(settings,reviewInput));
    assert.deepEqual(findings.map(g=>g.name),['篇幅冲突','栏目精简','多轮自检']);
    assert.equal(findings[0].samples[0].hit,'５００～８００ 字');
    assert.match(findings[0].impact,/800.*2000/);
    assert.match(findings[0].samples[0].where,/系统.*消息 1.*第 2 行/);
    assert.match(findings[1].samples[0].where,/开发者.*消息 4.*片段 2.*第 2 行/);
    assert.equal(findings[2].count,1);
    assert.doesNotMatch(JSON.stringify(findings),/私密对话|历史消息/);
    assert.ok(findings.every(g=>g.impact && g.tip));
}
assert.deepEqual(reviewInput,originalReview);
const reviewText = content=>reviewPreset([{role:'system',content}],normalize()).findings;
assert.equal(reviewText('不要反复检查。剧情分析不要精简。').length,0);
assert.equal(reviewText('剧情分析至少三千字。\n剧情分析 500～800 字。')[0].samples.length,2);
assert.equal(reviewText('逐条核对。'.repeat(30))[0].samples.length,5);
assert.doesNotMatch(JSON.stringify(reviewText('API_KEY=testing_only 反复检查。')),/testing_only/);
console.log('PASS: diagnostic locations, limits, exclusions, masking and unchanged settings');

function sample(text, finish='stop', tagName='story-record') {
    const r={stream:true,mode:'direct',route:'standard',family:'Carbon',protect:true,words:4,tagName};
    for(const c of text)collect({choices:[{delta:{content:c}}]},r,0.7);
    collect({choices:[{finish_reason:finish}]},r,0.9);
    return r;
}
const passed=sample('<STORY-record id="test">剧情<b>完整</b></story-record>后文');
assert.equal(passed.chars,4);
assert.match(presetCheck(passed,true),/字数达标/);
assert.equal(sample('<剧情>原创分析</剧情>','stop','剧情').chars,4);
const missing=sample('只有正文'), short=sample('<story-record>短</story-record>后文不计入');
const open=sample('<story-record>写够了也不算'), cut=sample('<story-record>字数达到</story-record>','length');
assert.match(presetCheck(missing,true),/未识别/);
assert.match(presetCheck(short,true),/还差 3/);
assert.match(presetCheck(open,true),/缺少闭合/);
assert.match(presetCheck(cut,true),/截断/);
const rows=[passed,missing,short,open,cut].map((r,i)=>snapshot({...r,thoughts:i===0?0:undefined,fragmentUnits:555,first:i,secret:prompt},10));
const [g]=groups(rows);
assert.equal(g.total,5);assert.equal(g.ok,4);assert.equal(g.first,1.5);
assert.equal(g.pass,1);assert.equal(g.checked,5);
assert.equal(g.thoughts,0);assert.equal(g.exactN,1);
assert.equal(groups([...rows,{...rows[0],route:'google'},{...rows[0],family:'Neon'}]).length,3);
assert.ok(!JSON.stringify(rows).includes(prompt));

const payload=': heartbeat\n\ndata: {"choices":[{"delta":{"content":"原文"}}]}\n\ndata: [DONE]\n\n';
const response=new Response(payload,{headers:{'content-type':'text/event-stream'}});
const r={stream:true,headersAt:1};let t=1;
await readUsage(response.clone(),r,()=>++t);
assert.ok(r.packetAt >= r.headersAt && r.first >= r.packetAt);
assert.equal(await response.text(),payload);
const nonstream={stream:false,headersAt:1};
await readUsage(Response.json({usageMetadata:{thoughtsTokenCount:0}}),nonstream,()=>2);
assert.equal(nonstream.packetAt,2);assert.equal(nonstream.first,undefined);assert.equal(nonstream.thoughts,0);
console.log('PASS: 48 mode/transport/model combinations, conflicts, preservation, timing, grouping and privacy');

import {tagCandidates, instruction, inspectHints} from '../core.js';
const preset = content => [{role:'system', content}];
assert.equal(normalize({}).tagMode,'auto');
assert.equal(normalize({tagName:'notes'}).tagMode,'manual');
assert.equal(normalize({tagName:'notes',tagMode:'auto'}).tagMode,'auto');
assert.deepEqual(tagCandidates([...preset('正文 <story>，禁止输出 <story-record>'),{role:'user',content:'<剧情分析>'}]),[]);
assert.deepEqual(tagCandidates([{role:'developer',content:[{type:'text',text:'可见剧情分析 <draft>至少 2000 字</draft>'}]}]),['draft']);
assert.deepEqual(tagCandidates(preset('输出 <analysis>分析</analysis>，正文 <story>')),['analysis']);
assert.deepEqual(tagCandidates(preset('创作记录 <memo>；剧情分析 <notes>；正文 <text>')),['memo','notes']);
assert.deepEqual(tagCandidates(preset('请使用 <story-record> 和 <STORY-RECORD>')),['story-record']);
const auto=normalize({mode:'direct',tagMode:'auto',tagName:'stale'});
assert.doesNotMatch(instruction(auto),/stale|story-record/);
assert.match(instruction(auto),/1500/);
assert.equal(withPresetMinimum(auto,preset('创作记录 <memo> 至少 2550 字')).words,2550);
function feed(text,options=[],override={}) {
    const state={stream:true,tagMode:'auto',tagOptions:options,words:2,protect:true,...override};
    collect({choices:[{delta:{reasoning_content:'<memo>不计</memo>'}}]},state,1);
    for(const char of text) collect({choices:[{delta:{content:char}}]},state,2);
    return state;
}
const match=feed('<MEMO id="test">段落<b>二</b></memo><正文>不计</正文>',['memo','notes']);
assert.equal(match.chars,3);assert.equal(match.matchedTag,'memo');assert.ok(match.closed && match.afterPreset);
const multi=feed('<memo>段落</memo><notes>分析</notes>',['memo','notes']);
assert.ok(multi.ambiguous);assert.equal(multi.chars,undefined);
assert.match(presetCheck(multi,true),/多个/);
assert.equal(feed('<story-record>测试</story-record>正文').chars,2);
assert.equal(feed('<any>不会计入</any>正文').chars,undefined);
assert.equal(feed('<story>不要计入</story>',['memo']).chars,undefined);
assert.equal(feed('<memo>段落</memo><notes>分析一</notes>',['memo'],{tagMode:'manual',tagName:'notes'}).chars,3);
assert.equal(feed('<notes>分析</notes>',['notes']).afterPreset,undefined);
assert.equal(feed('<memo>段落',['memo']).closed,undefined);
const vertexReply={tagMode:'auto',tagOptions:['剧情分析'],protect:true};
collect({candidates:[{content:{parts:[{thought:true,text:'<剧情分析>排除</剧情分析>'},{text:'<剧情分析>写完</剧情分析>'}]}}]},vertexReply,1);
assert.equal(vertexReply.chars,2);
console.log('PASS: auto, manual, multiple matches, no match, chunked tags, Vertex and migration');

const minimum=(text,overrides={})=>withPresetMinimum({...auto,...overrides},preset(text)).words;
for (const rule of ['至少 3000 字','\n至少 3000 字','篇幅 3000～4000 字','不少于三千字','三千至四千字',
    '3,000 字以上','字数要求：\n- 最低为 ３０００ 字','至少三千个汉字','3000字—4000字']) {
    const text='请输出可见剧情分析 <memo> '+rule+'。正文至少 5000 字';
    assert.equal(minimum(text),3000,rule);
    const req={...make(),messages:preset(text)};
    const strong=normalize({mode:'preset',protection:'strong'});
    prepare(req,strong,yaml);
    const added=req.messages[0].content.slice(text.length);
    assert.match(added,/至少 3000 字/);
    assert.doesNotMatch(added,/1500|5000|tokens|后台|内部推理/);
    assert.equal(req.reasoning_effort,'high');
    assert.equal(req.messages[0].content,text+'\n\n'+instruction(withPresetMinimum(strong,req.messages)));
}
assert.equal(minimum('创作记录：最低两千五百字'),2500);
assert.equal(minimum('剧情分析：至少三千零五十字'),3050);
assert.equal(minimum('剧情分析：至少三千五字'),3500);
assert.equal(minimum('创作记录 <memo>\n正文至少 5000 字'),1500);
assert.equal(minimum('创作记录 <memo>\n<story>至少 5000 字'),1500);
assert.equal(minimum('创作记录 <memo>\n状态栏至少 5000 字'),1500);
assert.equal(minimum('剧情分析：3000–4000字',{words:5000}),4000);
assert.equal(minimum('剧情分析：3000–4000字',{words:3500}),3500);
assert.equal(minimum('剧情分析：3000–4000字',{words:0}),0);
assert.equal(minimum('剧情分析：3000–4000字',{preserve:false}),1500);
assert.equal(minimum('剧情分析：3000–4000字。剧情分析：至少5000字'),0);
assert.equal(withPresetMinimum(auto,[{role:'user',content:'创作记录至少 4000 字'}]).words,1500);
assert.equal(withPresetMinimum(auto,[{role:'developer',content:[{text:'创作记录\n至少 4000 字'}]}]).words,4000);
for(const mode of ['low','preset']) {
    for(const protection of ['check','normal','strong']) {
        const req=make(), s=normalize({mode,protection});
        prepare(req,s,yaml);
        if(protection==='check') assert.deepEqual(req.messages,messages);
        else assert.match(req.messages[0].content,/原定长度/);
        assert.equal(req.reasoning_effort,mode==='low'?'low':'high');
        assert.doesNotMatch(instruction(s),/tokens/);
        assert.equal(instruction(s).includes('逐项写全'),protection==='strong');
        assert.equal(instruction({...s,preserve:false}),'');
    }
}
const repeated=feed('<memo>'+'甲'.repeat(900)+'</memo>正文隔开<MEMO a="b">'+'乙'.repeat(1600)+'</memo>',['memo']);
assert.equal(repeated.chars,2500);
assert.equal(repeated.sections,2);
assert.ok(repeated.closed && !repeated.afterPreset && !repeated.malformed);
assert.match(presetCheck(repeated,true),/2 段合计 2500/);
assert.equal(snapshot(repeated,2).sections,2);
const partial=feed('<memo>一二</memo>正文<memo>三',['memo']);
assert.ok(!partial.closed && !partial.afterPreset);
assert.match(presetCheck(partial,true),/缺少闭合/);
assert.ok(feed('<memo>一<memo>二</memo></memo>',['memo']).malformed);
assert.equal(groups(['normal','strong'].map(protection=>snapshot({...passed,protection},1))).length,2);
console.log('PASS: preset length rules, independent protection, repeated sections and history grouping');

const full = normalize({protection:'full', words:2000});
assert.equal(normalize().protection,'normal');
assert.equal(normalize({protection:'unknown'}).protection,'normal');
assert.equal(full.protection,'full');
for (const [rule, goal, conflict] of [
    ['剧情分析。正文至少 5000 字',2000,false],
    ['剧情分析 500～800 字',2000,true],
    ['剧情分析至少三千字',3000,false],
    ['剧情分析 500～800 字。剧情分析至少 3000 字',2000,true],
    ['剧情分析 1800～2500 字',2000,false],
]) {
    const effective=withPresetMinimum(full,preset(rule));
    assert.equal(effective.words,goal);
    assert.equal(effective.lengthConflict,conflict);
    const req={...make(),messages:preset(rule)};
    prepare(req,full,yaml,effective);
    const hint=instruction(effective);
    assert.ok(hint.includes('至少 '+goal+' 字'));
    assert.ok(req.messages[0].content.endsWith(hint));
    assert.equal(instruction(withPresetMinimum(full,req.messages)),hint);
}
assert.equal(full.words,2000);
assert.equal(instruction({...full,preserve:false}),'');
assert.equal(instruction({...full,mode:'off'}),'');
assert.doesNotMatch(instruction({...full,words:0}),/至少|2000/);
assert.match(instruction({...full,tagMode:'manual',tagName:'memo'}),/「memo」/);
for (const mode of ['off','low','soft','direct','prompt','preset']) {
    for (const transport of ['standard','google']) for (const chat_completion_source of ['custom','vertexai']) {
        const run=protection=>{
            const req={...make(),chat_completion_source};
            prepare(req,normalize({mode,transport,protection,usage:true}),yaml);
            const {messages:sent,...params}=req;
            if(mode==='off') assert.deepEqual(sent,messages);
            return params;
        };
        assert.deepEqual(run('full'),run('normal'));
    }
}
function savedReport(r) {
    const row=snapshot({...r,protection:'full'},1);
    return fullReport(row,row.status);
}
const almost=savedReport({...passed,chars:1832,words:2000});
assert.equal(almost.percent,91.6);
assert.match(almost.detail,/标签已闭合.*还差 168 字/);
assert.equal(savedReport({...passed,chars:19999,words:20000}).percent,99.9);
assert.equal(savedReport({...passed,words:0}).percent,null);
assert.equal(savedReport(passed).passed,true);
assert.equal(savedReport(repeated).percent,100);
assert.match(savedReport(repeated).amount,/2 段合计/);
assert.equal(savedReport(open).passed,false);
assert.equal(savedReport(cut).passed,false);
assert.match(savedReport(cut).detail,/截断/);
assert.equal(savedReport(multi),null);
assert.equal(savedReport(missing),null);
assert.equal(savedReport({...passed,malformed:true}),null);
assert.equal(fullReport({...passed,protection:'strong'},'已完成'),null);
assert.equal(groups(['normal','strong','full'].map(protection=>snapshot({...passed,protection},1))).length,3);
console.log('PASS: full length protection, request parity, progress and incomplete responses');

const template = '输出创作记录 <memo>\n## Phase【场景】\nStep 1\nStep 2\nPhase【人物】\nStep 3\nPhase【变化】\n</memo>';
const perSection = normalize({mode:'soft',budget:128,words:1500,protection:'full'});
const plan = (text, settings=perSection)=>withPresetMinimum(settings,preset(text));
assert.equal(plan(template).sections,3);
assert.match(instruction(plan(template)),/平均每段约 500 字/);
assert.equal(plan('剧情分析 <memo>\n【一】\n【二】\n</memo>').sections,2);
assert.equal(plan('创作记录 <memo>\nStep 1\nStep 2\n</memo>').sections,2);
for (const text of [template+template,template.replace('</memo>',''),template.replace('人物','人物（可选）'),template.replace('场景','场景五百字'),
    template+' 剧情分析 <other>',template+' 创作记录至少 3000 字', '创作记录 <memo></memo>\nPhase 1\nPhase 2']) {
    assert.doesNotMatch(instruction(plan(text)),/平均每段/);
}
assert.doesNotMatch(instruction(plan(template,{...perSection,words:0})),/平均每段|至少/);
assert.doesNotMatch(instruction(withPresetMinimum(perSection,[{role:'user',content:template}])),/平均每段|memo/);
for (const role of ['system','developer']) for (const rich of [true,false]) {
    const last='正文风格简洁。';
    const original=[
        {role:'system',content:'原始预设'},
        {role:'system',content:template},
        {role:'user',content:'前一轮'},
        {role:'assistant',content:'历史记录'},
        {role,content:rich?[{type:'text',text:last},{type:'image_url',image_url:{url:'stub'}}]:last},
        {role:'user',content:'本轮请求'},
        {role:'assistant',content:'预填'},
        {role:'system',name:'example_assistant',content:'示例'},
    ];
    const copy=structuredClone(original);
    for(const protection of ['check','normal','strong','full']) {
        const s={...perSection,protection};
        const req={...make(),messages:original};
        prepare(req,s,yaml);
        assert.deepEqual(original,copy);
        assert.equal(req.messages.length,original.length);
        assert.match(req.messages[0].content,/128 tokens/);
        for (const i of [1,2,3,5,6,7]) assert.deepEqual(req.messages[i],original[i]);
        const effective=withPresetMinimum(s,req.messages);
        assert.ok(inspectHints(req.messages,effective).sent);
        if (protection==='full') {
            assert.doesNotMatch(req.messages[0].content,/1500/);
            const tail=req.messages[4].content;
            assert.match(rich?tail[0].text:tail,/正文风格简洁。[\s\S]*「memo」[\s\S]*至少 1500 字[\s\S]*平均每段约 500 字/);
            if (rich) assert.deepEqual(tail[1],original[4].content[1]);
            const withoutTail=req.messages.filter((_,i)=>i!==4);
            assert.equal(inspectHints(withoutTail,effective).sent,false);
            assert.equal(inspectHints(withoutTail,effective).controlSent,true);
        } else assert.deepEqual(req.messages[4],original[4]);
        const once=structuredClone(req);
        prepare(req,s,yaml);
        assert.deepEqual(req,once);
    }
}
console.log('PASS: visible templates, late reminders, delivery checks and unchanged chat turns');

// A clone must emit deltas before EOF, even with a bad MIME type. Split
// both the UTF-8 text and CRLF line endings across single-byte chunks.
import {liveStats,phase} from '../core.js';
import {trackOutput,stallGuard} from '../resume.js';
const encoder = new TextEncoder();
for (const newline of ['\n','\r\n','\r']) {
    const data = [
        ': ping','','event: message','data: {"choices": [','data: {"delta":{"content":"春天"}}]}','',
        'data: {"usage":{"completion_tokens_details":{"reasoning_tokens":0}}}','','data: [DONE]','','',
    ].join(newline);
    let writer;
    const source = new Response(new ReadableStream({start(ctrl){writer=ctrl;}}),{headers:{'Content-Type':'application/json'}});
    const row = {stream:true,headersAt:1,outputUnits:0};
    const reading = readUsage(source.clone(),row,()=>2);
    for(const b of encoder.encode(data)) writer.enqueue(Uint8Array.of(b));
    const timeout = setTimeout(()=>writer.error(Error('waited for EOF')),3000);
    await reading;
    clearTimeout(timeout);
    writer.close();
    assert.equal(await source.text(),data);
    assert.equal(row.first,2);
    assert.equal(row.thoughts,0);
    assert.equal(row.outputUnits,8);
}
const jsonRow={stream:true};
await readUsage(new Response(JSON.stringify({choices:[{message:{content:'ok'}}],usage:{completion_tokens:7}},null,2),
    {headers:{'content-type':'application/json'}}),jsonRow,()=>3);
assert.equal(jsonRow.total,7);
assert.equal(jsonRow.first,3);
const interrupted={stream:true};
await readUsage(new Response('{"choices":[{"delta":{"content":"unfinished"}}]}\n'),interrupted,()=>1);
assert.equal(interrupted.unconfirmed,true);

const ac=new AbortController();
const proc={type:'normal',abortController:ac,result:'',messageId:0};
const current={streamingProcessor:proc,chat:[{mes:'正文'}],chatId:'chat',mainApi:'openai',eventTypes:{},
    chatCompletionSettings:{chat_completion_source:'custom'},getChatCompletionModel:()=>make().model,
    stopGeneration:()=>assert.fail('unexpected continuation')};
const local={stream:true,mode:'soft',outputUnits:0};
const sampleOutput=trackOutput(()=>current,ac.signal);
assert.equal(trackOutput(()=>current,new AbortController().signal),undefined);
const check=stallGuard(()=>current,()=>true,{addEventListener(){},querySelector:()=>({})})
    .arm(local,{...make(),type:'normal'},ac.signal);
proc.result='正文';
sampleOutput(local,4);
assert.equal(local.localAt,4);
assert.equal(local.first,undefined);
assert.equal(local.wrote,undefined);
assert.equal(local.thoughts,undefined);
assert.equal(liveStats(local,20,false).label,'输出中');
assert.equal(phase(local,false),'正在输出正文');
check(20);
collect({choices:[{delta:{content:'正文'}}]},local,21);
check(34);
delete local.localAt;
local.statsLost=true;
check(35);
assert.equal(phase(local,true),'统计读取中断');
assert.ok(!JSON.stringify(snapshot(local,35)).includes('正文'));
console.log('PASS: mislabeled SSE, multiline events, JSON, local output and continuation guards');
