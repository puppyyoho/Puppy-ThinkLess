import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, mkdir, mkdtemp, writeFile, readdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { termuxCommand } from '../termux.js';

const entry = 'termux-install.mjs';
const modules = [entry,'vertex-installer.js','openai-patch.js'];
const hash = createHash('sha256');
const sources = new Map();
for (const name of modules) {
    const text = (await readFile(new URL('../'+name,import.meta.url),'utf8')).replaceAll('\r\n','\n');
    sources.set(name,text);
    hash.update(text);
}
const install = termuxCommand();
assert.ok(install.includes(hash.digest('hex')), 'Refresh the local installer digest');
assert.doesNotMatch(install,/\n|https?:|curl|wget|sudo/);
assert.equal(install.replace('mjs" install;', 'mjs" remove;'),termuxCommand(true));

// Optional source fixtures: run the CLI only in freshly created private copies.
if (process.argv.length>2) {
    const base = await mkdtemp(join(tmpdir(),'puppy-local-'));
    const root = join(base,'SillyTavern');
    const backend = join(root,'src','endpoints','backends');
    const dest = join(backend,'chat-completions.js');
    const plugin = join(root,'data','default-user','extensions','Puppy-ThinkLess');
    await mkdir(plugin,{recursive:true});
    await mkdir(backend,{recursive:true});
    await writeFile(join(root,'package.json'),'{"type":"module"}');
    for (const [name,text] of sources) await writeFile(join(plugin,name),text);
    const run = (action,expected=0) => {
        const r=spawnSync(process.execPath,[join(plugin,entry),action],{cwd:root,encoding:'utf8'});
        assert.equal(r.status,expected,r.stderr);
        return r.stdout;
    };
    for (const file of process.argv.slice(2)) {
        const bytes = await readFile(file);
        await writeFile(dest,bytes);
        const previous=await readdir(backend);
        assert.match(run('install'),/已安装/);
        const after=await readFile(dest);
        assert.ok(after.toString().includes('X-Puppy-OpenAI-Forward'));
        assert.ok(after.toString().includes('X-Puppy-Vertex-Thinking'));
        const saved=(await readdir(backend)).filter(name=>!previous.includes(name));
        assert.equal(saved.length,1);
        assert.ok((await readFile(join(backend,saved[0]))).equals(bytes));
        assert.match(run('install'),/无需重复/);
        assert.ok((await readFile(dest)).equals(after));
        assert.equal((await readdir(backend)).length,previous.length+1);
        assert.match(run('remove'),/已恢复/);
        assert.ok((await readFile(dest)).equals(bytes));
        const backups = (await readdir(backend)).filter(name=>!previous.includes(name) && !saved.includes(name));
        assert.equal(backups.length,1);
        assert.ok((await readFile(join(backend,backups[0]))).equals(after));
        assert.match(run('remove'),/无需卸载/);
        assert.ok((await readFile(dest)).equals(bytes));
        assert.equal((await readdir(backend)).length,previous.length+2);
    }
    await writeFile(dest,'modified');
    run('install',1);
    run('remove',1);
    assert.equal(await readFile(dest,'utf8'),'modified');
}
console.log('PASS: offline command integrity and',process.argv.length-2,'local install/backup/restore fixtures');
