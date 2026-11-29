import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {alignMaterials, comparisonRelation, compareCandidates, sourceKey} from '../web/compare.js';
import {groupMembers} from '../web/groups.js';

const inputs = new Map(readFileSync(new URL('../../data/hongloumeng/inputs.jsonl', import.meta.url), 'utf8').trim().split(/\r?\n/).map(line => {const row = JSON.parse(line); return [row.case_id,row];}));
const references = new Map(readFileSync(new URL('../../data/hongloumeng/references.jsonl', import.meta.url), 'utf8').trim().split(/\r?\n/).map(line => {const row = JSON.parse(line); return [row.case_id,row];}));
const payload = id => ({input:inputs.get(id), reference:references.get(id)});
const simple = texts => ({input:{materials:texts.map((text,index)=>({id:`m${index+1}`,text}))},reference:{materials:[]}});

test('matching local material IDs cannot pair unrelated text', () => {
  const result = alignMaterials(simple(['左侧内容']), simple(['右侧内容']));
  assert.deepEqual(result.pairs, []);
  assert.deepEqual(result.leftOnly, [0]);
  assert.deepEqual(result.rightOnly, [0]);
});

test('a source coordinate requires the exact source revision, and null is not zero', () => {
  assert.equal(sourceKey({source:{source_id:'same'}, start_character:0, end_character_exclusive:10}), null);
  assert.equal(sourceKey({source:{source_sha256:'sha'}, start_character:null, end_character_exclusive:10}), null);
  assert.notEqual(sourceKey({source:{source_sha256:'sha'}, start_character:0, end_character_exclusive:10}), null);
});

test('real rose-dew deletion aligns the changed material by source and retains each actual text', () => {
  const left = payload('Q8b97bb7fa8ca31'), right = payload('Q1182b030a94341');
  const before = JSON.stringify([left, right]);
  const result = alignMaterials(left, right);
  assert.ok(result.pairs.some(pair => pair.left === 0 && pair.right === 0 && pair.status === 'changed' && pair.basis === 'source'));
  assert.ok(left.input.materials[0].text.includes('给柳五儿吃'));
  assert.ok(!right.input.materials[0].text.includes('给柳五儿吃'));
  assert.equal(JSON.stringify([left,right]), before);
});

test('insertion changes position but does not falsely claim order reversal', () => {
  const result = alignMaterials(simple(['甲', '乙']), simple(['前置噪声', '甲', '乙']));
  assert.equal(result.counts.moved, 0);
  assert.deepEqual(result.rightOnly, [0]);
});

test('reordering unique exact matches is detected without changing original order', () => {
  const result = alignMaterials(simple(['甲', '乙', '丙']), simple(['丙', '甲', '乙']));
  assert.equal(result.counts.identical, 3);
  assert.equal(result.counts.moved, 3);
  assert.deepEqual(result.pairs.map(pair=>[pair.left,pair.right]), [[0,1],[1,2],[2,0]]);
});

test('repeated identical passages are counted once per appearance and not assigned identity', () => {
  const result = alignMaterials(simple(['甲', '甲']), simple(['甲']));
  assert.equal(result.pairs.length,1);
  assert.equal(result.pairs[0].duplicate,true);
  assert.equal(result.pairs[0].moved,false);
  assert.deepEqual(result.leftOnly,[1]);
});

test('empty-material checks remain empty and are never filled from a base record', () => {
  const left = simple(['原题材料']), right = simple([]);
  const result = alignMaterials(left, right);
  assert.deepEqual(result.pairs,[]);
  assert.deepEqual(result.leftOnly,[0]);
  assert.equal(right.input.materials.length,0);
});

test('repeated source intervals do not force a changed-text correspondence after an exact match', () => {
  const left = simple(['相同文本', '另一个裁切']), right = simple(['相同文本', '另一种裁切']);
  for (const value of [left, right]) value.reference.materials = value.input.materials.map(material=>({id:material.id, source:{source_sha256:'known-source'},start_character:0,end_character_exclusive:100}));
  const result = alignMaterials(left,right);
  assert.equal(result.counts.identical,1);
  assert.equal(result.counts.changed,0);
  assert.deepEqual(result.leftOnly,[1]);
  assert.deepEqual(result.rightOnly,[1]);
});

test('only same-base or same-group records are offered, and same ID is not a comparison', () => {
  const a = {case_id:'a',base_id:'a',group_id:'g'};
  const b = {case_id:'b',base_id:'a',group_id:'g'};
  const c = {case_id:'c',base_id:'c',group_id:'g'};
  const d = {case_id:'d',base_id:'d',group_id:'other'};
  assert.equal(comparisonRelation(a,b),'same_base');
  assert.equal(comparisonRelation(a,c),'same_group');
  assert.equal(comparisonRelation(a,a),'same');
  assert.equal(comparisonRelation(a,d),'unrelated');
  assert.deepEqual(compareCandidates({records:[a,b,c,d]},a),[b,c]);
});

test('group membership is based on current base IDs and excludes attached records', () => {
  const catalog={taxonomy:{groups:[{id:'g',base_case_ids:['a','b','v']}]},records:[{case_id:'a',role:'mother'},{case_id:'b',role:'mother'},{case_id:'v',role:'variant'}]};
  assert.deepEqual(groupMembers(catalog,'g').records.map(record=>record.case_id),['a','b']);
  assert.equal(groupMembers(catalog,'missing'),null);
});
