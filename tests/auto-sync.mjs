import assert from 'node:assert/strict';
import { syncPerson } from '../auto-sync.js';
import { sources } from '../backfill.js';

const ctx = {
    characters:[{avatar:'A.png',name:'private character'}],
    groups:[{id:'g1',name:'private group',chats:['group-file']}],
    getRequestHeaders:()=>({}),
};
const [person,group] = sources(ctx);
const files = new Map();
const index = {
    async get(key) { return structuredClone(files.get(key)); },
    async put(key,value) { files.set(key,structuredClone(value)); },
    async remove(key) { files.delete(key); },
};
const archives=['old-file','fork-file'];
const day = new Date(2026,0,2,12);
const yesterday = +new Date(2026,0,1,10);
const tomorrow = new Date(2026,0,3,8);
let reads=[], forkRev=1, fail=false, checkpoint;
const meta = file => ({
    file_id:file,file_name:file+'.jsonl',file_size:'5 KB',
    chat_items:file==='fork-file'?forkRev:1, last_mes:+day, mes:'private preview',
});
globalThis.fetch=async (path,opts)=>{
    const body=JSON.parse(opts.body);
    assert.equal(opts.mode,'same-origin');
    if (path==='/api/characters/chats') return Response.json(archives.map(meta));
    if (path==='/api/chats/group/info') return Response.json(meta(body.id));
    assert.ok(['/api/chats/get','/api/chats/group/get'].includes(path));
    const file=body.file_name || body.id;
    reads.push(file);
    if (file==='fork-file' && fail) return new Response(null,{status:500});
    const messages=[
        {is_user:true,mes:'private text',send_date:yesterday},
        {is_user:false,mes:'答复',send_date:yesterday+60000},
        {is_user:true,mes:'today',send_date:+day},
    ];
    if (file==='fork-file') messages.splice(2,0,{is_user:false,mes:'甲'.repeat(forkRev),send_date:yesterday+120000});
    return Response.json(messages);
};
const writes=[];
const run = (who=person,date=day,ac=new AbortController())=>syncPerson(ctx,who,ac.signal,index,async rows=>{
    writes.push(rows);
    return rows;
},n=>{if(n===2) checkpoint?.abort();},date);
checkpoint = new AbortController();
await assert.rejects(run(person,day,checkpoint),{name:'AbortError'});
assert.deepEqual(reads,['old-file']);
assert.equal(writes.length,0);
checkpoint=null;
await run();
assert.deepEqual(reads,archives);
assert.equal(writes.length,1);
assert.equal(writes[0].length,2);
assert.equal(writes[0][1].day,'2026-01-02');
assert.equal(writes[0][1].sent,1);
assert.equal(writes[0][0].sent,1);
assert.equal(writes[0][0].replies,2);
assert.equal(writes[0][0].chars,3);
assert.doesNotMatch(JSON.stringify([...files]),/private|A\.png|答复|甲|today|old-file|fork-file/);
reads=[];
await run();
assert.deepEqual(reads,[]);
assert.equal(writes.length,1);
// Simulate upgrading with an unchanged manifest and yesterday-only summary.
delete files.get(person.id+':complete').version;
await run();
assert.deepEqual(reads,[]);
assert.equal(writes.at(-1)[1].sent,1);
assert.equal(writes.length,2);
forkRev++;
await run();
assert.deepEqual(reads,['fork-file']);
assert.equal(writes.at(-1)[0].chars,4);
reads=[];
await run(person,tomorrow);
assert.deepEqual(reads,[]);
assert.equal(writes.at(-1).length,2);
assert.equal(writes.at(-1)[1].sent,1);
assert.equal(writes.length,3);
fail=true;forkRev++;
await assert.rejects(run(person,tomorrow));
assert.equal(writes.length,3);
fail=false;
await run(person,tomorrow);
assert.equal(writes.at(-1)[0].chars,5);
reads=[];
await run(group);await run(group);
assert.deepEqual(reads,['group-file']);
assert.equal(writes.at(-1)[0].id,group.id);
reads=[];
await syncPerson(ctx,person,new AbortController().signal,index,async rows=>{
    writes.push(rows);
    return rows;
},()=>{},tomorrow,{liveSince:yesterday+30000});
assert.deepEqual(reads,[]);
assert.equal(writes.at(-1)[0].ms,30000);
assert.equal(writes.at(-1)[0].chars,5);
console.log('PASS: per-file checkpoint, partial failure, metadata changes, group sync, privacy, midnight and shared branches');
