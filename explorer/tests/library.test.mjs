import test from 'node:test';
import assert from 'node:assert/strict';
import { readFilters, filtersHash, filterRecords, groupRecords, paginate } from '../web/library.js';

const base = (id, props = {}) => ({ case_id: id, question: id, search_text: id, role: 'mother', base_id: id, parent_id: null, direction_id: 'D01', group_id: 'G1', task_types: ['identity'], operation: 'base', run_status: 'unrun', ...props });
const records = [
  base('a', { question: '迎春的谜底', search_text: '迎春的谜底 算盘', run_status: 'completed' }),
  base('b', { search_text: '探春 风筝', run_status: 'technical_missing' }),
  base('c', { group_id: 'G2', direction_id: 'D02', task_types: ['kinship'] }),
  base('a-noise', { role: 'variant', base_id: 'a', parent_id: 'a', operation: 'targeted_noise', search_text: '独特噪声 附加材料', run_status: 'completed' }),
  base('a-step', { role: 'independent_step', base_id: 'a', parent_id: 'a-noise', operation: 'step', search_text: '附加材料 第一步', run_status: 'completed' })
];
const defaults = () => readFilters();

test('default view counts full base questions without including their child records', () => {
  assert.deepEqual(filterRecords(records, defaults()).records.map(r => r.case_id), ['a', 'b', 'c']);
});
test('technical missing is distinct from completed and unrun', () => {
  for (const [run, ids] of [['completed', ['a']], ['technical_missing', ['b']], ['unrun', ['c']]]) {
    assert.deepEqual(filterRecords(records, { ...defaults(), run }).records.map(r => r.case_id), ids);
  }
});
test('related text search returns each owning base once and preserves exact matching records', () => {
  const plain = filterRecords(records, { ...defaults(), q: '附加材料' });
  assert.equal(plain.records.length, 0);
  const related = filterRecords(records, { ...defaults(), q: '附加材料', related: true });
  assert.deepEqual(related.records.map(r => r.case_id), ['a']);
  assert.deepEqual(related.relatedMatches.get('a').map(r => r.case_id), ['a-noise', 'a-step']);
});
test('current base run status is not borrowed from a child run', () => {
  const changed = records.map(r => r.case_id === 'a' ? { ...r, run_status: 'unrun' } : r);
  assert.equal(filterRecords(changed, { ...defaults(), q: '附加材料', related: true, run: 'completed' }).records.length, 0);
});
test('operation filters bases by their related ways, while all-record mode filters current rows', () => {
  assert.deepEqual(filterRecords(records, { ...defaults(), operation: 'step' }).records.map(r => r.case_id), ['a']);
  assert.deepEqual(filterRecords(records, { ...defaults(), operation: 'step', view: 'all' }).records.map(r => r.case_id), ['a-step']);
});
test('group results keep nonmatching neighbors separate from matching base count', () => {
  const selected = filterRecords(records, { ...defaults(), q: '算盘' }).records;
  const groups = groupRecords(selected, records, [{ id: 'G1', title: '灯谜', base_case_ids: ['a', 'b'], reason: '不同问题' }]);
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].matched.map(r => r.case_id), ['a']);
  assert.deepEqual(groups[0].others.map(r => r.case_id), ['b']);
});
test('a linked group route filters only its own base questions', () => {
  assert.deepEqual(filterRecords(records, { ...defaults(), group: 'G2' }).records.map(r => r.case_id), ['c']);
});
test('exact child identifiers remain directly accessible without enabling related search', () => {
  const result = filterRecords(records, { ...defaults(), q: 'A-NOISE' });
  assert.equal(result.exactRecord.case_id, 'a-noise');
  assert.equal(result.records.length, 0);
});
test('pagination clamps removed pages and contains no duplicated row', () => {
  const items = Array.from({ length: 43 }, (_, i) => i);
  const pages = [1, 2, 3].flatMap(page => paginate(items, page).items);
  assert.deepEqual(pages, items);
  assert.equal(paginate(items, 100).page, 3);
  assert.deepEqual(paginate([], 3), { items: [], page: 1, pages: 1, start: 0, total: 0 });
});
test('query state survives URL serialization, rejects invalid statuses, and omits irrelevant role filters', () => {
  const state = { ...defaults(), q: '迎春 算盘', direction: 'D01', view: 'groups', related: true, page: 2, role: 'variant' };
  const hash = filtersHash(state);
  assert.equal(hash.includes('role='), false);
  assert.deepEqual(readFilters(new URLSearchParams(hash.split('?')[1])), { ...state, role: '' });
  assert.equal(readFilters(new URLSearchParams('run=wrong&page=-5&view=wrong')).page, 1);
  assert.equal(readFilters(new URLSearchParams('run=wrong')).run, '');
});
