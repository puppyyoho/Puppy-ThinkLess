import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { mountUpdates, version } from '../updates.js';

test('notice and extension versions agree',async () => {
    const manifest = JSON.parse(await readFile(new URL('../manifest.json',import.meta.url),'utf8'));
    assert.equal(manifest.version,version);
});

function fixture(t) {
    let ready, scheduled;
    const toggle = {}, settings = {}, events = [], storage = new Map();
    globalThis.document = {hidden:false,querySelector:()=>null};
    t.after(()=>{delete globalThis.document;});
    t.mock.method(globalThis,'setTimeout',(fn,delay)=>{scheduled = {fn,delay};});
    t.mock.method(globalThis,'clearTimeout',()=>{scheduled = null;});
    const ctx = {
        accountStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
        eventTypes:{APP_READY:'ready'},
        eventSource:{on:(_,handler)=>{ready=handler;}},
        saveSettingsDebounced:()=>{},
        Popup:{show:{text:async (title,message)=>events.push({title,message})}},
    };
    function start(returning) {
        mountUpdates(ctx,settings,toggle,returning,()=>false);
        ready();
    }
    return {start,toggle,settings,events,ctx,tick:()=>scheduled?.fn(),delay:()=>scheduled?.delay};
}

test('returning user sees one popup after generation, refresh stays quiet',async t=>{
    const app = fixture(t);
    app.ctx.isGenerating = ()=>true;
    app.start(true);
    await app.tick();
    assert.equal(app.events.length,0);
    assert.equal(app.delay(),15000);
    app.ctx.isGenerating = ()=>false;
    await app.tick();
    assert.equal(app.events.length,1);
    assert.equal(app.events[0].title,'嘎嘎烧烤已更新至 '+version);
    for (const section of ['小狗战报优化','TT 酒馆适配','插件兼容性优化','新增版本更新提醒']) {
        assert.ok(app.events[0].message.includes(section));
    }
    app.start(true);
    await app.tick();
    assert.equal(app.events.length,1);
});

test('no upgrade popup for first installation and disabled notices stay off',async t=>{
    const app = fixture(t);
    app.start(false);
    await app.tick();
    app.start(true);
    await app.tick();
    assert.equal(app.events.length,0);
    app.toggle.checked = false;
    app.toggle.onchange();
    assert.equal(app.settings.updateNotices,false);
    app.start(true);
    assert.equal(app.delay(),undefined);
});
