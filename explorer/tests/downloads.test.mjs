import test from 'node:test';
import assert from 'node:assert/strict';
import {renderMarkdown, safeLink} from '../web/documents.js';
import {exportSelection, mapLimited} from '../web/library.js';

test('source document display escapes HTML and only links mapped local files or HTTP sources',()=>{
  const html=renderMarkdown('<script>bad()</script>\n[bad](javascript:alert)\n[local](../../secret)\n[guide](guide.md)\n[official](https://example.com/)',{'guide.md':'data/docs/guide.md'},[{id:'guide',path:'data/docs/guide.md'}]);
  assert.ok(!html.includes('<script>'));assert.ok(!html.includes('href="javascript:'));assert.ok(!html.includes('../../secret'));
  assert.ok(html.includes('href="#/document/guide"'));assert.ok(html.includes('href="https://example.com/"'));
  assert.equal(safeLink('data/../secret'),'');assert.equal(safeLink('file:///secret'),'');
  assert.ok(renderMarkdown('[题目](references.jsonl#L1)',{'references.jsonl#L1':'#/case/Q123'}).includes('href="#/case/Q123"'));
  assert.ok(renderMarkdown('[指南](guide.md#section)',{'guide.md#section':'data/docs/guide.md#section'},[{id:'guide',path:'data/docs/guide.md'}]).includes('href="#/document/guide"'));
});
test('filtered downloads default to matching bases, explicitly expand current families, and never expand all-record searches',()=>{
  const rows=[{case_id:'b',base_id:'b',role:'mother'},{case_id:'v',base_id:'b',role:'variant'},{case_id:'s',base_id:'b',role:'independent_step'},{case_id:'x',base_id:'x',role:'mother'}];
  assert.deepEqual(exportSelection([rows[0]],rows).map(r=>r.case_id),['b']);
  assert.deepEqual(exportSelection([rows[0]],rows,true).map(r=>r.case_id),['b','v','s']);
  assert.deepEqual(exportSelection([rows[1]],rows,true,true).map(r=>r.case_id),['v']);
});
test('bounded download reads preserve source order and stop the download when a read fails',async()=>{
  let active=0,peak=0;
  const result=await mapLimited([0,1,2,3,4],async value=>{active++;peak=Math.max(peak,active);await new Promise(resolve=>setTimeout(resolve,5-value));active--;return value*2;},2);
  assert.deepEqual(result,[0,2,4,6,8]);assert.equal(peak,2);
  await assert.rejects(mapLimited([1,2],async()=>{throw new Error('read failed');}),/read failed/);
});
