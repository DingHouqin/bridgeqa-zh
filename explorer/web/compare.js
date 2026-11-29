import {esc, textValue, recordStatus, roleLabel} from './shared.js';
import {conditionLabel, referenceItems, referenceQuotes, referenceProofRecord} from './detail.js';

const caseLink = id => `#/case/${encodeURIComponent(id)}`;
const hasValue = value => value != null && (typeof value === 'object' ? Object.keys(value).length > 0 : String(value).length > 0);

export function comparisonRelation(left, right) {
  if (!left || !right) return 'missing';
  if (left.case_id === right.case_id) return 'same';
  if (left.base_id && left.base_id === right.base_id) return 'same_base';
  if (left.group_id && left.group_id === right.group_id) return 'same_group';
  return 'unrelated';
}

export function compareCandidates(catalog, left) {
  return catalog.records.filter(record => ['same_base', 'same_group'].includes(comparisonRelation(left, record)));
}

// Source coordinates are usable only when the source revision and exact interval are known.
// Local material IDs, chapter numbers and shared answers never establish correspondence.
export function sourceKey(material) {
  const source = material?.source || {};
  const start = material?.start_character;
  const end = material?.end_character_exclusive;
  if (!source.source_sha256 || !Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start) return null;
  return JSON.stringify([source.source_sha256, start, end]);
}

export function alignMaterials(leftPayload, rightPayload) {
  const left = leftPayload.input.materials || [], right = rightPayload.input.materials || [];
  const leftSource = new Map((leftPayload.reference?.materials || []).map(item => [item.id, item]));
  const rightSource = new Map((rightPayload.reference?.materials || []).map(item => [item.id, item]));
  const pairs = [], usedLeft = new Set(), usedRight = new Set();
  const groupIndices = (materials, key, used) => {
    const groups = new Map();
    materials.forEach((material, index) => {
      if (used.has(index)) return;
      const value = key(material);
      if (value == null || value === '') return;
      if (!groups.has(value)) groups.set(value, []);
      groups.get(value).push(index);
    });
    return groups;
  };
  const leftTexts = groupIndices(left, material => material.text, usedLeft);
  const rightTexts = groupIndices(right, material => material.text, usedRight);
  for (const [text, leftIndices] of leftTexts) {
    const rightIndices = rightTexts.get(text) || [];
    for (let n = 0; n < Math.min(leftIndices.length, rightIndices.length); n++) {
      const li = leftIndices[n], ri = rightIndices[n];
      pairs.push({left: li, right: ri, status: 'identical', basis: 'text', duplicate: leftIndices.length > 1 || rightIndices.length > 1, moved: false});
      usedLeft.add(li); usedRight.add(ri);
    }
  }
  const leftKeys = groupIndices(left, material => sourceKey(leftSource.get(material.id)), new Set());
  const rightKeys = groupIndices(right, material => sourceKey(rightSource.get(material.id)), new Set());
  for (const [key, indices] of leftKeys) {
    const matches = rightKeys.get(key);
    if (indices.length !== 1 || matches?.length !== 1) continue;
    const li = indices[0], ri = matches[0];
    if (usedLeft.has(li) || usedRight.has(ri)) continue;
    pairs.push({left: li, right: ri, status: 'changed', basis: 'source', duplicate: false, moved: false});
    usedLeft.add(li); usedRight.add(ri);
  }
  // Insertion alone does not imply reordering. Only an inversion among unique matches does.
  for (const pair of pairs) {
    if (pair.duplicate) continue;
    pair.moved = pairs.some(other => !other.duplicate && (other.left - pair.left) * (other.right - pair.right) < 0);
  }
  pairs.sort((a, b) => a.left - b.left);
  const leftOnly = left.flatMap((_, index) => usedLeft.has(index) ? [] : [index]);
  const rightOnly = right.flatMap((_, index) => usedRight.has(index) ? [] : [index]);
  return {pairs, leftOnly, rightOnly, counts: {
    identical: pairs.filter(pair => pair.status === 'identical').length,
    changed: pairs.filter(pair => pair.status === 'changed').length,
    moved: pairs.filter(pair => pair.moved).length,
    leftOnly: leftOnly.length, rightOnly: rightOnly.length,
  }};
}

function requirementsHtml(input) {
  return [['作答说明', input.instruction], ['回答规则', input.answer_policy], ['输出要求', input.output_contract]]
    .filter(([, value]) => value != null).map(([label, value]) => `<div class="bq-compare-requirement"><h3>${label}</h3>${typeof value === 'string' ? `<p>${esc(value)}</p>` : `<pre>${esc(JSON.stringify(value, null, 2))}</pre>`}</div>`).join('');
}

function referenceHtml(payload, side) {
  const reference = payload.reference;
  const items = referenceItems(reference);
  const quotes = !items.length || items.some(item => !item.material_ids.length) ? referenceQuotes(reference) : [];
  const materialIndex = new Map(payload.input.materials.map((material, index) => [material.id, index]));
  const answer = reference.answer?.length ? textValue(reference.answer) : reference.answer_status === 'insufficient' ? '材料不足' : '未登记答案文本';
  return `<p class="bq-compare-answer">${esc(answer)}</p>${reference.answer_order_matters ? '<p>答案保留登记的先后顺序。</p>' : ''}<p class="bq-compare-note">${reference.answer_status === 'answerable' ? '答案性质：可答' : reference.answer_status === 'insufficient' ? '答案性质：材料不足' : '答案性质未单列登记'}</p>
    ${items.length ? `<h3>${items.every(item => item.kind === 'review') ? '已登记的缺证说明' : '参考依据'}</h3>` : '<p>本记录未登记逐项参考依据，可查看完整参考记录。</p>'}
    ${[...items, ...quotes].map(item => `<div class="bq-compare-proof"><p>${esc(item.claim)}</p><div>${item.material_ids.filter(id => materialIndex.has(id)).map(id => `<button type="button" class="bq-compare-text-button" data-material-target="${side}-${materialIndex.get(id)}">材料 ${materialIndex.get(id) + 1}</button>`).join('')}</div></div>`).join('')}
    <details class="bq-compare-raw" data-full-proof="${side}"><summary>完整参考与特殊要求</summary><pre></pre></details>`;
}

function historyHtml(payload) {
  const models = Array.isArray(payload.model_results) ? payload.model_results : [];
  if (!models.length) return '<p>这条记录尚无历史作答。</p>';
  return models.map(model => {
    const config = model.evidence?.configuration?.model;
    const mismatch = config && model.model && config !== model.model;
    const missing = model.status === 'technical_missing';
    const raw = model.original_response;
    return `<section class="bq-compare-run"><h3>${esc(mismatch ? '模型登记待核对' : model.model || '模型未登记')}</h3><p class="bq-compare-note">${esc(model.run_id)}</p>${mismatch ? `<p>记录模型：${esc(model.model)}；运行配置：${esc(config)}。</p>` : ''}${missing ? '<p>技术缺失：没有取得完整作答，不计为语义答错。</p>' : `<p class="bq-compare-note">完整历史原答</p><pre>${esc(typeof raw === 'string' ? raw : raw == null ? '原答未登记' : JSON.stringify(raw, null, 2))}</pre>`}<a href="#/result/${encodeURIComponent(model.case_id)}?run=${encodeURIComponent(model.run_id)}">查看实际历史输入与既有判分</a></section>`;
  }).join('');
}

export async function renderCompare(container, context) {
  const {catalog, loadCase, navigate, params} = context;
  const byId = new Map(catalog.records.map(record => [record.case_id, record]));
  let leftId = params?.get('left') || '';
  let rightId = params?.get('right') || '';
  let leftRecord = byId.get(leftId), rightRecord = byId.get(rightId);
  if (!leftId && !rightId) {
    leftId = 'Q8b97bb7fa8ca31'; rightId = 'Q1182b030a94341';
    leftRecord = byId.get(leftId); rightRecord = byId.get(rightId);
  }
  if (!leftRecord) throw new Error('没有找到要对照的题目，请从题目详情或相关题组选择。');
  const candidates = compareCandidates(catalog, leftRecord);
  if (!rightId && candidates.length) {
    rightRecord = candidates.find(record => record.case_id === leftRecord.base_id) || candidates[0];
    rightId = rightRecord.case_id;
  }
  const relation = comparisonRelation(leftRecord, rightRecord);
  if (!['same_base', 'same_group'].includes(relation)) {
    container.innerHTML = `<article class="bq-compare-page"><a href="${caseLink(leftId)}">返回题目</a><h1>选择有关联的两道题</h1><p>${relation === 'same' ? '两侧选中了同一条记录。' : relation === 'missing' ? '没有找到另一条可对照的记录。' : '这两条记录没有登记为同一基础题的其他出法或同一相关题组。'}</p>${candidates.length ? `<p>选择一条已登记的关联记录：</p><div class="bq-compare-candidates">${candidates.map(record => `<a href="#/compare?left=${encodeURIComponent(leftId)}&right=${encodeURIComponent(record.case_id)}">${esc(record.question)} · ${esc(conditionLabel(record, catalog.taxonomy))}</a>`).join('')}</div>` : '<p>本题目前没有可供对照的关联记录。</p>'}</article>`;
    return;
  }
  const [leftPayload, rightPayload] = await Promise.all([loadCase(leftId), loadCase(rightId)]);
  if (!container.isConnected) return;
  document.title = '两题对照 · BridgeQA';
  const sides = [{name: '左侧', key: 'left', record: leftRecord, payload: leftPayload}, {name: '右侧', key: 'right', record: rightRecord, payload: rightPayload}];
  const alignment = alignMaterials(leftPayload, rightPayload);
  const option = record => `<option value="${esc(record.case_id)}"${record.case_id === rightId ? ' selected' : ''}>${esc(record.question)} · ${esc(conditionLabel(record, catalog.taxonomy))} · ${record.material_count}份 / ${record.material_characters}字符</option>`;
  const materialsHtml = ({key, payload}) => {
    const materials = payload.input.materials || [];
    const other = key === 'left' ? 'right' : 'left';
    return `<div class="bq-compare-material-column" aria-label="${key === 'left' ? '左侧' : '右侧'}实际材料">${materials.length ? materials.map((material, index) => {
      const pair = alignment.pairs.find(item => item[key] === index);
      const status = pair?.status === 'identical' ? '全文相同' : pair?.status === 'changed' ? '文本改变' : '仅本侧列出 · 未自动配对';
      return `<section tabindex="-1" id="bq-compare-${key}-${index}" class="bq-compare-material${pair?.status === 'changed' ? ' is-changed' : ''}" data-identical="${Boolean(pair?.status === 'identical' && !pair.moved)}"><div class="bq-compare-material-head"><strong>${key === 'left' ? '左' : '右'}侧材料 ${index + 1}</strong><span>${esc(material.id)}</span></div><div class="bq-compare-diff-label"><span>${status}${pair?.moved ? ' · 顺序变化' : ''}</span>${pair ? `<button type="button" data-material-target="${other}-${pair[other]}">定位${other === 'left' ? '左' : '右'}侧材料 ${pair[other] + 1}</button>` : ''}</div><p class="bq-compare-material-text">${esc(material.text)}</p>${pair?.basis === 'source' ? '<p class="bq-compare-note">依据同一来源版本和原文区间配对；两侧实际材料分别保留。</p>' : pair?.duplicate ? '<p class="bq-compare-note">存在重复全文，按出现次数对应，不推断重复段落的身份或顺序。</p>' : ''}</section>`;
    }).join('') : '<p class="bq-compare-empty">本记录不提供材料。</p>'}<p class="bq-compare-empty" data-hidden-empty hidden>本侧材料均与另一侧全文相同，且未检测到顺序变化。</p></div>`;
  };
  container.innerHTML = `<article class="bq-compare-page">
    <div class="bq-compare-topline"><a href="${caseLink(leftId)}">返回左侧题目</a><a href="#/group/${encodeURIComponent(leftRecord.group_id)}">查看相关题组</a></div>
    <header class="bq-compare-heading"><p class="bq-eyebrow">${relation === 'same_base' ? '同一道基础题下的关联记录' : '相关但目标不同的问题'}</p><h1>两题对照</h1><p class="bq-compare-note">${relation === 'same_base' ? '两侧属于同一道基础题，可能改变问法、材料、要求或查询步骤。' : '两侧属于同一相关题组，各自保留不同的查询目标。'}同组或同题不表示同协议、单因素对照；这里不计算成绩变化。</p></header>
    <form class="bq-compare-picker"><label for="bq-compare-other">更换右侧题目<select id="bq-compare-other">${candidates.map(option).join('')}</select></label><button type="submit" class="bq-secondary">查看对照</button><button type="button" class="bq-secondary" data-swap>交换左右</button></form>
    <nav class="bq-compare-jumps" aria-label="对照页内容"><button type="button" data-section-target="questions">问题与要求</button><button type="button" data-section-target="materials">材料差异</button><button type="button" data-section-target="reference">参考与依据</button><button type="button" data-section-target="history">历史作答</button></nav>
    <section id="bq-compare-questions" class="bq-compare-section"><h2>问题与作答要求</h2><div class="bq-compare-columns">${sides.map(({name, record, payload}) => `<section class="bq-compare-question"><p class="bq-compare-side-label">${name} · ${esc(roleLabel(record.role))} · ${esc(conditionLabel(record, catalog.taxonomy))}</p><h3>${esc(payload.input.question)}</h3><p class="bq-compare-note">${esc(recordStatus(record.run_status))} · ${payload.input.materials.length}份材料 · ${record.material_characters}字符</p><a href="${caseLink(record.case_id)}">单独阅读这道题</a>${requirementsHtml(payload.input)}</section>`).join('')}</div></section>
    <section id="bq-compare-materials" class="bq-compare-section"><div class="bq-compare-section-head"><h2>材料差异</h2><label><input type="checkbox" id="bq-compare-changes"> 隐藏相同且顺序未变的材料</label></div><p class="bq-compare-note">${alignment.counts.identical}对全文相同 · ${alignment.counts.changed}对文本改变 · ${alignment.counts.moved}对发生顺序变化 · 左侧${alignment.counts.leftOnly}份、右侧${alignment.counts.rightOnly}份未自动配对</p><p class="bq-compare-note">两侧各自按原顺序完整展示。仅用全文或唯一来源区间建立对应；“未自动配对”不表示已经确认新增或删除。</p><div class="bq-compare-locators">${sides.map(({key, name, payload}) => `<label for="bq-compare-jump-${key}">${name}定位材料<select id="bq-compare-jump-${key}" data-jump-side="${key}"><option value="">选择材料</option>${payload.input.materials.map((material, index) => `<option value="${index}">材料 ${index + 1} · ${esc(material.id)}</option>`).join('')}</select></label>`).join('')}</div><div class="bq-compare-columns bq-compare-materials">${sides.map(materialsHtml).join('')}</div></section>
    <section id="bq-compare-reference" class="bq-compare-section"><h2>参考与依据</h2><div class="bq-compare-columns">${sides.map(({key, name, payload}) => `<details class="bq-compare-disclosure"><summary>查看${name}参考答案与依据</summary><div>${referenceHtml(payload, key)}</div></details>`).join('')}</div></section>
    <section id="bq-compare-history" class="bq-compare-section"><h2>历史作答</h2><p class="bq-compare-note">原答按实际运行保留。统一格式后未重新实测；实际历史输入、判分和协议在各自结果页查看。</p><div class="bq-compare-columns">${sides.map(({name, record, payload}) => `<details class="bq-compare-disclosure"><summary>${name} · ${esc(recordStatus(record.run_status))}</summary><div>${historyHtml(payload)}</div></details>`).join('')}</div></section>
  </article>`;
  const restoreMaterials = () => {
    container.querySelector('#bq-compare-changes').checked = false;
    container.querySelectorAll('.bq-compare-material').forEach(material => {material.hidden = false;});
    container.querySelectorAll('[data-hidden-empty]').forEach(message => {message.hidden = true;});
  };
  const focusMaterial = target => {
    restoreMaterials();
    const material = container.querySelector('#bq-compare-' + target);
    container.querySelectorAll('.is-located').forEach(element => element.classList.remove('is-located'));
    material?.classList.add('is-located');
    material?.scrollIntoView({block: 'center'});
    material?.focus({preventScroll: true});
  };
  container.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.hasAttribute('data-swap')) navigate(`#/compare?left=${encodeURIComponent(rightId)}&right=${encodeURIComponent(leftId)}`);
    if (button.dataset.materialTarget) focusMaterial(button.dataset.materialTarget);
    if (button.dataset.sectionTarget) container.querySelector('#bq-compare-' + button.dataset.sectionTarget)?.scrollIntoView({block: 'start'});
  });
  container.querySelector('.bq-compare-picker').addEventListener('submit', event => {
    event.preventDefault();
    navigate(`#/compare?left=${encodeURIComponent(leftId)}&right=${encodeURIComponent(container.querySelector('#bq-compare-other').value)}`);
  });
  container.addEventListener('change', event => {
    if (event.target.id === 'bq-compare-changes') {
      container.querySelectorAll('.bq-compare-material').forEach(material => {material.hidden = event.target.checked && material.dataset.identical === 'true';});
      container.querySelectorAll('.bq-compare-material-column').forEach(column => {column.querySelector('[data-hidden-empty]').hidden = !event.target.checked || !column.querySelectorAll('.bq-compare-material').length || [...column.querySelectorAll('.bq-compare-material')].some(material => !material.hidden);});
    }
    if (event.target.dataset.jumpSide && event.target.value !== '') focusMaterial(event.target.dataset.jumpSide + '-' + Number(event.target.value));
  });
  container.addEventListener('toggle', event => {
    const details = event.target;
    if (!details.open || !details.dataset.fullProof || details.dataset.loaded) return;
    const reference = details.dataset.fullProof === 'left' ? leftPayload.reference : rightPayload.reference;
    const answerRequirements = Object.fromEntries(Object.entries(reference.annotations || {}).filter(([key, value]) => /answer|numeric|cardinality|quantifier|ordered|target_contract/i.test(key) && hasValue(value)));
    details.querySelector('pre').textContent = JSON.stringify({answer: reference.answer, answer_status: reference.answer_status, answer_order_matters: reference.answer_order_matters, answer_requirements: answerRequirements, ...referenceProofRecord(reference)}, null, 2);
    details.dataset.loaded = 'true';
  }, true);
}
