import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {judgmentSummary,originalInputParts,selectResult,scoreValue,modelIdentity,readableReviews,filterRunRecords} from '../web/models.js';

const rows=readFileSync(new URL('../../data/hongloumeng/model-results.jsonl',import.meta.url),'utf8').trim().split(/\r?\n/).map(JSON.parse);
test('technical missing never becomes a semantic failure or pending completed answer',()=>{
  const missing=rows.find(row=>row.status==='technical_missing');
  assert.equal(judgmentSummary(missing).key,'technical_missing');
  assert.equal(modelIdentity(missing).label,'模型登记待核对');
  assert.match(modelIdentity(missing).note,/gpt-6\.1-luna/);
  assert.match(modelIdentity(missing).note,/gpt-6-luna/);
});
test('approved scores preserve semantic uncertainty and distinguish a false dispute flag from failure',()=>{
  const pending=rows.find(row=>row.case_id==='Q004');
  assert.equal(judgmentSummary(pending).key,'pending');
  assert.equal(judgmentSummary({status:'completed',scores:{A:'P',unresolved_dispute:false}}).key,'completed');
  assert.equal(scoreValue('L','U'),'待复核');
  assert.equal(scoreValue('unresolved_dispute',false),'无未决争议');
});
test('stored progress bounds and not-run values do not become zero scores or five-sample rates',()=>{
  assert.equal(scoreValue('pass@1',{score:null,status:'not_run'}),'该项未运行');
  assert.equal(scoreValue('pass@5',{score:null,status:'needs_review',lower_bound:{numerator:0,denominator:1},upper_bound:{numerator:1,denominator:1}}),'待复核 · 已存下界 0/1，上界 1/1');
});
test('historical contexts and output_schema are read without borrowing current inputs',()=>{
  const old=rows.find(row=>row.run_id.startsWith('deletion'));
  const parts=originalInputParts(old);
  assert.equal(parts.question,old.original_input.question);
  assert.deepEqual(parts.materials,old.original_input.contexts.map(x=>({id:x.context_id,text:x.text})));
  assert.ok(parts.requirements.some(x=>x.key==='output_schema'));
  assert.equal(originalInputParts({original_input:null,input:{question:'must not leak'}}).available,false);
  assert.equal(originalInputParts({original_input:{question:'Unknown shape',documents:[{content:'not empty'}]}}).available,false);
  assert.equal(originalInputParts({original_input:{question:'Malformed material',materials:[{id:'m1',content:'not text'}]}}).available,false);
});
test('all 182 historical inputs preserve exact questions and all 2268 actual material appearances',()=>{
  let count=0;
  for(const row of rows){
    const parts=originalInputParts(row),original=row.original_input;
    assert.equal(parts.available,true,row.case_id);
    assert.equal(parts.question,original.question,row.case_id);
    const materials=original.materials||original.contexts;
    assert.deepEqual(parts.materials,materials.map(item=>({id:item.id??item.context_id,text:item.text})),row.case_id);
    count+=parts.materials.length;
  }
  assert.equal(count,2268);
});
test('incomplete proofs and determined endpoint zero remain visible in failure filtering',()=>{
  for(const scores of [{proof_and_observable_steps_completeness:'不完整'},{'pass^5':{status:'determined',score:{numerator:0,denominator:1}}},{A:'F',L:'U'}]){
    const row={status:'completed',question:'q',case_id:'x',scores};
    assert.equal(filterRunRecords([row],{status:'failed'}).length,1);
  }
});
test('result selection cannot fall back to a different protocol',()=>{
  const payload={model_results:[rows[0]]};
  assert.equal(selectResult(payload,'another-run'),null);
  assert.equal(selectResult(payload,rows[0].run_id),rows[0]);
});
test('run filters retain explicit technical-missing and pending semantics',()=>{
  const records=rows.map(row=>({...row,question:row.original_input?.question||'',current_role:'mother'}));
  assert.equal(filterRunRecords(records,{status:'technical_missing'}).length,1);
  assert.equal(filterRunRecords(records,{status:'completed'}).length,181);
  assert.ok(filterRunRecords(records,{status:'pending'}).every(row=>row.status==='completed'));
  assert.equal(filterRunRecords(records,{query:'q-b661af922134036d'})[0].status,'technical_missing');
});
test('review display includes original independent reasons without using them as approved scores',()=>{
  const record=rows.find(row=>row.run_id==='graph-expansion-v26-deepseek-first-r2');
  assert.ok(readableReviews(record).some(item=>item.source==='独立审核'&&item.label==='外显证明'));
  assert.ok(readableReviews(rows.find(row=>row.status==='technical_missing')).some(item=>/access denied/.test(item.text)));
});
