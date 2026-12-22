import assert from 'node:assert/strict';
import { test } from 'node:test';
import { battleReport } from '../battle.js';

const report = values => battleReport({id:'2', status:'已完成', stream:true, headersAt:82, first:83,
    thoughts:0, target:0, protect:true, closed:true, chars:3256, words:3000, ...values});

test('PVP uses header wait and time to first text separately, even on dual success', () => {
    const row = report();
    assert.equal(row.title,'双重达标');
    assert.match(row.text,/82 秒.*PVP.*1 秒.*原生思考.*0 tokens.*预设思维链/);
    assert.match(report({thoughts:128,target:256}).text,/128 tokens.*没超出目标/);
    assert.equal(report({headersAt:30,first:40,protect:false}).title,'PVP 幸存者');
    for (const [headersAt,first] of [[29,30],[30,41],[82,80],[undefined,83]]) {
        assert.doesNotMatch(report({headersAt,first}).text,/疑似|像是在打/);
    }
    assert.doesNotMatch(report({stream:false,duration:92}).text,/PVP/);
    assert.equal(report({headersAt:1,first:3,protect:false}).title,'极速出字');
});

test('overruns, missing counters and preset shortfalls preserve the actual amounts', () => {
    assert.match(report({thoughts:1536,target:512}).text,/1536 tokens.*1024 tokens/);
    const unknown = report({thoughts:undefined,fragmentEstimate:42});
    assert.equal(unknown.title,'用量未知');
    assert.doesNotMatch(unknown.text,/为零|42|0 tokens/);
    assert.doesNotMatch(report({target:null,thoughts:800}).text,/压住|超出|没守住/);
    assert.match(report({chars:1200,words:2000}).text,/1200 字.*800 字/);
    for (const state of [{ambiguous:true},{malformed:true},{closed:false},{chars:0},{words:0}]) {
        assert.notEqual(report(state).title,'双重达标');
    }
});

test('incomplete replies and route warnings do not claim success', () => {
    for (const status of ['已停止','HTTP 429','内容被过滤','达到输出上限','统计读取中断']) {
        assert.equal(report({status}).title,'暂不评分');
    }
    const modelRoute = {requested:'Carbon',first:'Flash Lite',last:'Flash Lite'};
    assert.match(report({modelRoute}).text,/Carbon.*Flash Lite.*不评分/);
    assert.equal(report({modelRoute:{...modelRoute,change:'Neon'}}).title,'返回标识变化');
    assert.doesNotMatch(report({modelRoute:{...modelRoute,requested:'private'}}).text,/private/);
});

test('each record retains its wording while different IDs vary the report', () => {
    for (const row of [{},{protect:false,thoughts:23,target:128},{thoughts:null},{chars:1},{thoughts:125}]) {
        const copies = new Set();
        for (let i=0;i<50;i++) {
            const input = {...row,id:String(i)};
            assert.deepEqual(report(input), report({...input}));
            copies.add(report(input).text);
        }
        assert.ok(copies.size >= 5 && copies.size <= 10);
    }
});
