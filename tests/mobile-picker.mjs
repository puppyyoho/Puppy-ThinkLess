import assert from 'node:assert/strict';
import { mountVertexInstaller } from '../vertex-installer.js';

// A host may advertise these methods yet never return a usable handle.
const abort = async () => { throw new DOMException('aborted','AbortError'); };
const wrong = async () => [{getFile: async () => new File([''], 'wrong.js')}];
function panel(methods, secure = true) {
    globalThis.window = {...methods, crypto:secure ? globalThis.crypto : undefined};
    const controls = {};
    mountVertexInstaller({querySelector(selector) {
        const key=selector.slice(8,-1);
        const node = {hidden:true,classList:{toggle(name,state) { node[name]=state; }}};
        return controls[key]=node;
    }});
    return controls;
}
try {
    for (const reject of [abort, async()=>null, async()=>{throw new DOMException('blocked','SecurityError');}]) {
        let opened=0;
        const ui=panel({showDirectoryPicker:reject, showOpenFilePicker:() => {opened++; return reject();}});
        assert.equal(ui.import.hidden,true);
        await ui.folder.onclick();
        assert.equal(opened,0);
        assert.match(ui.status.textContent,/未选到文件夹/);
        assert.ok(ui.pick.primary && !ui.pick.disabled && !ui.path.hidden && !ui.import.hidden);
        await ui.pick.onclick();
        assert.equal(opened,1);
        assert.ok(ui.import.primary && ui.apply.hidden && !ui.input.disabled && !ui.help.hidden);
        assert.match(ui.status.textContent,/未选到文件/);
        window.showOpenFilePicker=wrong;
        await ui.pick.onclick();
        assert.match(ui.status.textContent,/请选酒馆/);
        assert.ok(ui.apply.hidden && !ui.import.hidden);
    }
    const plain=panel({});
    assert.ok(plain.folder.hidden && plain.pick.hidden && !plain.import.hidden);
    const single=panel({showOpenFilePicker:abort});
    assert.ok(single.folder.hidden && single.pick.primary && !single.import.hidden);
    const folder=panel({showDirectoryPicker:abort});
    await folder.folder.onclick();
    assert.ok(folder.pick.hidden && folder.import.primary && !folder.import.hidden);
    const insecure=panel({},false);
    assert.ok(insecure.folder.hidden && insecure.pick.hidden && insecure.import.hidden);
} finally {
    delete globalThis.window;
}
console.log('PASS: unavailable and rejected pickers, single file, read-only fallback and secure context');
