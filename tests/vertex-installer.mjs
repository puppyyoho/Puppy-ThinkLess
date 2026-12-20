import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { findVertexFile, planPatch, writePatch } from '../vertex-installer.js';
import { editOpenAiPatch } from '../openai-patch.js';

const file = text => new File([text], 'chat-completions.js');
await assert.rejects(planPatch(new File([''], 'settings.json')), /请选择|请选/);
await assert.rejects(planPatch(file('custom backend')), /不符/);
await assert.rejects(planPatch(file('isGemini4Model(m) || isGemini4 ? thinkingBudget.toUpperCase()')), /Vertex 原生档位支持/);
let writes = 0;
const handle = {
    requestPermission:async () => 'denied',
    createWritable:async () => { writes++; },
};
await assert.rejects(writePatch(handle, {}, {}), /权限/);
assert.equal(writes, 0);

const opened = [];
const directory = {
    async getDirectoryHandle(name, options) {
        assert.equal(options.create, false);
        opened.push(name);
        return this;
    },
    async getFileHandle(name, options) {
        assert.equal(options.create, false);
        opened.push(name);
        return handle;
    },
};
assert.equal((await findVertexFile(directory)).handle,handle);
assert.deepEqual(opened, ['src','endpoints','backends','chat-completions.js']);
for (const [name, expected] of [['src',['endpoints','backends']],['endpoints',['backends']],['backends',[]]]) {
    opened.length=0;
    const found=await findVertexFile({...directory,name});
    assert.equal(found.handle,handle);
    assert.equal(found.path,[name,...expected].join(' › '));
    assert.deepEqual(opened,[...expected,'chat-completions.js']);
}
const parent={name:'SILLY',async getDirectoryHandle(name) {
    if(name==='SillyTavern') return directory;
    throw new DOMException('', 'NotFoundError');
}};
assert.equal((await findVertexFile(parent)).path,'SILLY › SillyTavern › src › endpoints › backends');
for (const name of ['NotFoundError','TypeMismatchError']) {
    const wrong = {getDirectoryHandle:async () => {throw new DOMException('',name);}};
    await assert.rejects(findVertexFile(wrong), /酒馆根目录/);
}
const denied = new DOMException('', 'NotAllowedError');
await assert.rejects(findVertexFile({...directory,getFileHandle:async () => {throw denied;}}), denied);
assert.equal(writes,0);

// Optional arguments are read-only, unmodified SillyTavern source fixtures.
// All simulated writes stay in memory.
for (const path of process.argv.slice(2)) {
    const stock = (await readFile(path, 'utf8')).replaceAll('\r\n','\n');
    for (const newline of ['\n','\r\n']) {
        const source = stock.replaceAll('\n', newline);
        let saved = source;
        const backup = new Map();
        const storage = {setItem:backup.set.bind(backup),getItem:backup.get.bind(backup)};
        const target = {
            getFile:async () => file(saved),
            requestPermission:async () => 'granted',
            createWritable:async () => {
                let staged;
                return {write:async value => { staged=value; }, close:async () => { saved=staged; }};
            },
        };
        const plan = await planPatch(file(source));
        assert.equal(plan.version, 'stock');
        const old=plan.after.split(newline);
        editOpenAiPatch(old,true);
        const upgrade=await planPatch(file(old.join(newline)));
        assert.equal(upgrade.version,'vertex');
        assert.ok(upgrade.after===plan.after);
        const removeOld = await planPatch(file(old.join(newline)), {removeOnly:true});
        assert.equal(removeOld.uninstall,true);
        assert.ok(removeOld.after===source);
        await assert.rejects(writePatch(target, plan, {}), /备份/);
        assert.equal(saved,source);
        await assert.rejects(writePatch(target, {...plan,after:'invalid'}, storage), /文件已变化/);
        await assert.rejects(writePatch({...target,createWritable:async () => ({
            write:async () => {}, close:async () => {},
        })}, plan, storage), /写入未确认/);
        assert.equal(saved,source);
        await writePatch(target,plan,storage);
        assert.equal([...backup.values()][0],source);
        assert.equal(saved,plan.after);
        await assert.rejects(writePatch(target,plan,storage), /文件已变化/);
        const rollback = await planPatch(file(saved));
        assert.equal(rollback.uninstall,true);
        await writePatch(target,rollback,storage);
        assert.equal(saved,source);
    }
}
console.log('PASS: Vertex installer guards, ' + (process.argv.length-2) + ' stock fixtures');
