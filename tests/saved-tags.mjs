import assert from 'node:assert/strict';
import { countPreset, normalize, parseTagName, prepare } from '../core.js';
import { createMemory, savedTags } from '../profiles.js';

assert.equal(parseTagName('  <剧情记录> '),'剧情记录');
assert.equal(parseTagName('Story.Record_2:cn'),'Story.Record_2:cn');
assert.equal(parseTagName('A'.repeat(48)), 'A'.repeat(48));
for (const invalid of ['','a b','<story id="1">','</story>','<tag><next>','1tag','a'.repeat(49),null,42]) {
    assert.equal(parseTagName(invalid),'');
}
const settings = normalize({tagMode:'manual',tagName:'story-record',mode:'soft',preserve:true,protection:'normal'});
settings.profiles = {
    a:{...settings,tagName:'剧情记录'},
    b:{...settings,tagName:'STORY-RECORD'},
    c:{...settings,tagMode:'auto',tagName:'not-saved'},
};
const library = savedTags(settings);
assert.deepEqual(library.items,['story-record','剧情记录']);
assert.equal(library.add('<Story-Record>'),'story-record');
assert.equal(library.add('bad tag'),'');
const memory = createMemory(settings);
memory.toggle(true);
memory.select({id:'a'});
memory.view.tagName = library.add('scene-note');
memory.save();
assert.deepEqual(library.items,['story-record','剧情记录','scene-note']);
assert.equal(settings.profiles.a.savedTags,undefined);
assert.equal(memory.resolve({id:'b'}).tagName,'STORY-RECORD');
assert.equal(memory.resolve({id:'c'}).tagMode,'auto');
const request = {model:'neon',chat_completion_source:'custom',messages:[]};
prepare(request,memory.view,{parse:JSON.parse,stringify:JSON.stringify});
assert.match(JSON.stringify(request.messages),/<scene-note>/);
assert.doesNotMatch(JSON.stringify(request.messages),/story-record|剧情记录/);
const result = {tagMode:'manual',tagName:memory.view.tagName};
countPreset(result,'<story-record>ignored</story-record><scene-note>内容</scene-note>');
assert.equal(result.chars,2);
library.remove('剧情记录');
const restored = JSON.parse(JSON.stringify(settings));
assert.deepEqual(savedTags(restored).items,['story-record','scene-note']);
assert.equal(createMemory(restored).resolve({id:'a'}).tagName,'scene-note');
assert.deepEqual(savedTags({...settings,savedTags:[]}).items,[]);
console.log('PASS: shared tags, migration, validation, deduplication, profiles and single-tag request scope');
