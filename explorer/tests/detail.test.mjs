import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { referenceItems, referenceQuotes, referenceProofRecord } from '../web/detail.js';

const records = readFileSync(new URL('../../data/hongloumeng/references.jsonl', import.meta.url), 'utf8')
  .trim().split(/\r?\n/).map(JSON.parse);
const byId = new Map(records.map(record => [record.case_id, record]));

test('string witness steps retain actual text without invented quote alignment', () => {
  const record = byId.get('Q32602d77639706');
  assert.equal(record.proof.length, 0);
  const items = referenceItems(record);
  assert.deepEqual(items.map(item => item.claim), record.proof_witnesses[0].steps);
  assert.ok(items.every(item => item.material_ids.length === 0));
  const quotes = referenceQuotes(record);
  assert.equal(quotes.length, 3);
  assert.deepEqual(quotes.map(item => item.claim), record.annotations.proof_quotes.map(item => item.quote));
  assert.deepEqual(quotes.map(item => item.material_ids), [['m1'], ['m2'], ['m2']]);
});

test('object witness steps preserve registered material links', () => {
  const record = byId.get('Q1182b030a94341');
  assert.equal(record.proof.length, 0);
  const items = referenceItems(record);
  assert.equal(items.length, 4);
  assert.deepEqual(items.map(item => item.claim), record.proof_witnesses[0].steps.map(step => step.relation));
  assert.deepEqual(items.map(item => item.material_ids), [['m1'], ['m2'], ['m3'], ['m3']]);
});

test('missing-identity diagnosis retains its semantic explanation without claiming a positive proof', () => {
  const record = byId.get('q-d6ec2cd8f5ea');
  assert.equal(record.proof_witnesses[0].no_positive_proof_when_identity_missing, true);
  const items = referenceItems(record);
  assert.equal(items.length, 1);
  assert.equal(items[0].kind, 'review');
  assert.equal(items[0].claim, record.proof_witnesses[0].semantic_review);
  assert.deepEqual(items[0].material_ids, []);
});

test('all empty-proof records with witnesses expose their existing content', () => {
  const fallbackRecords = records.filter(record => !record.proof.length && record.proof_witnesses.length);
  assert.equal(fallbackRecords.length, 16);
  for (const record of fallbackRecords) {
    const items = referenceItems(record);
    assert.ok(items.length > 0, record.case_id);
    assert.ok(items.every(item => item.claim && item.claim !== '已登记证明步骤'), record.case_id);
    const witness = record.proof_witnesses.find(item => item.steps?.length);
    if (witness?.steps.every(step => typeof step === 'string')) assert.deepEqual(items.map(item => item.claim), witness.steps, record.case_id);
  }
});

test('complete proof payload preserves alternatives, quotes, requirements and every witness', () => {
  for (const record of records) {
    const proof = referenceProofRecord(record);
    assert.deepEqual(proof.proof_witnesses, record.proof_witnesses, record.case_id);
    assert.deepEqual(proof.proof_graph, record.proof_graph, record.case_id);
    assert.deepEqual(proof.proof_requirements, record.proof_requirements, record.case_id);
    for (const [key, value] of Object.entries(record.annotations || {})) {
      if (/proof|graph_evidence/i.test(key)) assert.deepEqual(proof.annotations[key], value, `${record.case_id}: ${key}`);
    }
  }
  const alternativeRecord = records.find(record => record.annotations?.proof_alternatives);
  assert.ok(alternativeRecord, 'Canonical alternative proofs should be retained');
  assert.deepEqual(referenceProofRecord(alternativeRecord).annotations.proof_alternatives, alternativeRecord.annotations.proof_alternatives);
});
