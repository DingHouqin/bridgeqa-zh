import { esc, textValue, labelFor, downloadJson } from './shared.js';

// Display canonical records without rewriting inputs, references, or historical judgments.
const ROLES = { mother: '基础题', variant: '其他出法', diagnostic: '检查题', independent_step: '拆分小题' };
const CONDITION_NAMES = {
  necessary_support_deleted_name_retained: '删除关键支持 · 保留姓名',
  name_absent_deleted: '删除关键支持 · 移除姓名',
  baseline: '调整回答要求',
  baseline_actual_hearer_plus_multiple_uncle_candidate_branches: '实际听者与多位舅舅候选',
  baseline_hypothetical_logic_control: '条件逆推检查',
  '4000_character_noise_hypothetical_logic_control': '条件逆推检查 · 4000字符',
  exact_563_character_ordinary_noise_control: '普通干扰 · 563字符',
  exact_character_ordinary_noise_matched_to_four_belief_copies: '普通干扰 · 与四次重复等长',
  four_full_scope_false_belief_copies: '重复误信内容4次 · 保留适用范围',
  initial_proposal_sentence_repeated_13_full_stage_scope_retained: '重复最初提议13次 · 保留完整阶段',
  missing_actual_hearer_identity_diagnostic: '缺少实际听者身份',
  same_multiset_actual_hearer_evidence_at_back: '相同材料 · 实际听者依据在后',
  parent_chain_wording_merge: '合并亲属关系问法',
  endpoint_only: '只问最终目标',
};

const hasContent = value => value != null && (Array.isArray(value) ? value.length > 0 : typeof value === 'object' ? Object.keys(value).length > 0 : String(value).length > 0);
const jsonText = value => JSON.stringify(value, null, 2);
const route = id => '#/case/' + encodeURIComponent(id);

export function conditionLabel(record, taxonomy = {}) {
  if (record.role === 'mother') return '基础题';
  const condition = String(record.condition || '');
  const length = condition.match(/(?:noise_)?(4000|16000|32000)(?:_character)?/);
  const position = condition.match(/evidence_(front|middle|back)/);
  if (length && position) return `${length[1]}字符 · 依据${{ front: '在前', middle: '居中', back: '在后' }[position[1]]}`;
  return CONDITION_NAMES[condition] || labelFor(taxonomy.operations || {}, record.operation) || ROLES[record.role] || '当前出法';
}

export function referenceItems(reference) {
  if (reference.proof?.length) return reference.proof.map(item => ({
    claim: item.claim || '', material_ids: item.material_ids || [], evidence: [], source: 'proof',
  }));
  const witness = (reference.proof_witnesses || []).find(item => Array.isArray(item.steps) && item.steps.length);
  const relationWitness = (reference.proof_witnesses || []).find(item => Array.isArray(item.shortest_relation_proof) && item.shortest_relation_proof.length);
  const steps = witness?.steps || relationWitness?.shortest_relation_proof || (Array.isArray(reference.proof_graph) ? reference.proof_graph : reference.proof_graph?.steps) || [];
  const items = steps.map(step => {
    if (typeof step === 'string') return { claim: step, material_ids: [], evidence: [], source: 'proof_witnesses' };
    const evidence = Array.isArray(step.evidence) ? step.evidence : step.material_id ? [{ material_id: step.material_id, quote: step.quote }] : [];
    return {
      claim: step.subject && step.object ? `${step.subject} —${step.relation || '关系'}→ ${step.object}` : step.relation || step.claim || textValue(step.output) || step.id || '已登记证明步骤',
      material_ids: [...new Set(evidence.map(item => item.material_id).filter(Boolean))],
      evidence, source: witness || relationWitness ? 'proof_witnesses' : 'proof_graph',
    };
  });
  if (items.length) return items;
  return (reference.proof_witnesses || []).filter(item => typeof item.semantic_review === 'string' && item.semantic_review).map(item => ({
    claim: item.semantic_review, material_ids: [], evidence: [], source: 'proof_witnesses', kind: 'review',
  }));
}

export function referenceQuotes(reference) {
  return (reference.annotations?.proof_quotes || []).filter(item => typeof item.quote === 'string' && item.quote).map(item => ({
    claim: item.quote, material_ids: item.material_id ? [item.material_id] : [], evidence: [item], source: 'proof_quotes',
  }));
}

export function referenceProofRecord(reference) {
  return {
    proof_status: reference.proof_status, proof: reference.proof, proof_witnesses: reference.proof_witnesses,
    proof_graph: reference.proof_graph, proof_requirements: reference.proof_requirements,
    annotations: Object.fromEntries(Object.entries(reference.annotations || {}).filter(([key]) => /proof|graph_evidence/i.test(key))),
  };
}

function chapterLabel(chapter) {
  if (chapter == null) return '回数未登记';
  if (typeof chapter === 'number') return `第${chapter}回`;
  if (Array.isArray(chapter)) return chapter.map(chapterLabel).join('、');
  if (typeof chapter === 'object') return chapter.title || chapter.label || (chapter.chapter != null ? chapterLabel(chapter.chapter) : textValue(chapter));
  return /^\d+$/.test(String(chapter)) ? `第${chapter}回` : String(chapter);
}

function parseResponse(raw) {
  if (raw && typeof raw === 'object') return raw;
  if (typeof raw !== 'string') return null;
  try { return JSON.parse(raw); } catch { /* Keep the exact original string available. */ }
  const match = raw.match(/^\s*```(?:json)?\s*([\s\S]*?)\s*```\s*$/i);
  if (match) { try { return JSON.parse(match[1]); } catch { /* Do not repair historical output. */ } }
  return null;
}

function matchedText(text, query) {
  if (!query) return esc(text);
  const source = String(text), lower = source.toLocaleLowerCase(), needle = query.toLocaleLowerCase();
  let cursor = 0, at = lower.indexOf(needle), html = '';
  while (at !== -1) {
    html += esc(source.slice(cursor, at)) + '<mark>' + esc(source.slice(at, at + query.length)) + '</mark>';
    cursor = at + query.length;
    at = lower.indexOf(needle, cursor);
  }
  return html + esc(source.slice(cursor));
}

export async function renderDetail(container, context) {
  const { id, catalog, loadCase, navigate } = context;
  const startHash = window.location.hash;
  const record = catalog.records.find(item => item.case_id === id);
  if (!record) throw new Error('题库中没有这条记录。');
  const payload = await loadCase(id);
  if (window.location.hash !== startHash) return;
  const { input, reference } = payload;
  const models = Array.isArray(payload.model_results) ? payload.model_results : [];
  const taxonomy = catalog.taxonomy || {};
  const recordMap = new Map(catalog.records.map(item => [item.case_id, item]));
  const bases = catalog.records.filter(item => item.role === 'mother');
  const baseIndex = bases.findIndex(item => item.case_id === record.base_id);
  const group = (Array.isArray(taxonomy.groups) ? taxonomy.groups : Object.values(taxonomy.groups || {})).find(item => item.id === record.group_id);
  const groupIds = group?.base_case_ids || [record.base_id];
  const conditions = catalog.records.filter(item => item.base_id === record.base_id && item.role !== 'independent_step')
    .sort((a, b) => (a.role === 'mother' ? 0 : a.role === 'diagnostic' ? 2 : 1) - (b.role === 'mother' ? 0 : b.role === 'diagnostic' ? 2 : 1));
  const conditionId = record.role === 'independent_step' ? record.parent_id : id;
  const steps = catalog.records.filter(item => item.role === 'independent_step' && item.parent_id === conditionId);
  const referenceProof = referenceItems(reference);
  // Quotes are registered at record level; no inferred step-to-quote alignment.
  const proofQuotes = !referenceProof.length || referenceProof.some(item => !item.material_ids.length) ? referenceQuotes(reference) : [];
  const evidenceItems = [...referenceProof, ...proofQuotes];
  const materials = input.materials || [];
  const sourceMap = new Map((reference.materials || []).map(item => [item.id, item]));
  const state = { analysis: context.params?.get('tab') === 'history' && models.length ? 'history' : 'reference', proof: null, model: 0, query: '' };
  const storedJson = new Map();
  let storedCounter = 0;
  const jsonDisclosure = (label, value, open = false) => {
    const key = String(++storedCounter);
    storedJson.set(key, value);
    return `<details class="bq-original-output" data-json-disclosure="${key}"${open ? ' open' : ''}><summary>${esc(label)}</summary><pre class="bq-model-response"></pre></details>`;
  };
  const libraryHash = context.libraryHash || sessionStorage.getItem('bridgeqa.libraryHash') || '#/library';
  const backHref = /^#\/library(?:[?&].*)?$/.test(libraryHash) ? libraryHash : '#/library';
  const modelState = record.run_status === 'completed' ? '有历史作答' : record.run_status === 'technical_missing' ? '技术缺失' : '未运行';
  const requirements = [['作答说明', input.instruction], ['回答规则', input.answer_policy], ['输出要求', input.output_contract]].filter(([, value]) => value != null);
  const answerMetadata = Object.fromEntries(Object.entries(reference.annotations || {}).filter(([key, value]) => /answer|numeric|cardinality|quantifier|ordered|target_contract/i.test(key) && hasContent(value)));
  const chain = []; const seen = new Set();
  for (let current = recordMap.get(conditionId); current && !seen.has(current.case_id); current = recordMap.get(current.parent_id)) {
    seen.add(current.case_id); chain.unshift(current);
  }
  const conditionOption = item => `${conditionLabel(item, taxonomy)}${item.role === 'mother' ? '' : ` · ${item.material_count}份 / ${item.material_characters}字符`}`;
  const relationCount = conditions.length - 1;

  container.innerHTML = `
    <div class="bq-study-page">
      <div class="bq-study-topline">
        <a class="bq-back" href="${esc(backHref)}">返回题库</a>
        <div class="bq-detail-actions"><a href="#/input/${encodeURIComponent(id)}">只看题面</a><button type="button" data-download-input>下载当前输入</button></div>
      </div>
      <header class="bq-study-title">
        <div class="bq-study-kicker"><span>${esc(record.direction_label)}</span><span class="bq-role-mark">${esc(ROLES[record.role])}</span>${record.role !== 'mother' ? `<span class="bq-current-condition">${esc(conditionLabel(recordMap.get(conditionId) || record, taxonomy))}</span>` : ''}</div>
        <h1 id="bq-detail-question">${esc(input.question)}</h1>
        <div class="bq-study-meta"><span>${esc((record.task_types || []).map(key => labelFor(taxonomy.task_types || {}, key)).join(' / '))}</span><span>${esc(modelState)}</span></div>
        ${requirements.length ? `<details class="bq-study-requirements"><summary>作答要求</summary><div id="bq-detail-requirements">${requirements.map(([label, value]) => `<div class="bq-requirement"><strong>${esc(label)}</strong>${typeof value === 'string' ? `<p>${esc(value)}</p>` : `<pre class="bq-model-response">${esc(jsonText(value))}</pre>`}</div>`).join('')}</div></details>` : ''}
      </header>
      ${groupIds.length > 1 || conditions.length > 1 || steps.length ? `
      <details class="bq-relations" id="bq-relations"${record.role !== 'mother' || context.params?.get('relations') === '1' ? ' open' : ''}>
        <summary><span>关联题目</span><span>${groupIds.length > 1 ? `同组${groupIds.length}道基础题` : ''}${groupIds.length > 1 && relationCount ? ' · ' : ''}${relationCount ? `${relationCount}条其他出法与检查` : ''}</span></summary>
        <div class="bq-relations-content">
          <div class="bq-inline-actions"><a href="#/group/${encodeURIComponent(record.group_id)}">查看相关题组</a><a href="#/compare?left=${encodeURIComponent(id)}${id !== record.base_id ? '&right='+encodeURIComponent(record.base_id) : ''}">${id !== record.base_id ? '与基础题对照' : '选择两题对照'}</a></div>
          ${groupIds.length > 1 ? `<div id="bq-related-bases"><h3>相关基础题</h3>${groupIds.map(baseId => recordMap.get(baseId)).filter(Boolean).map(item => `<a href="${route(item.case_id)}" class="${item.case_id === record.base_id ? 'is-current' : ''}"${item.case_id === record.base_id ? ' aria-current="page"' : ''}>${esc(item.question)}</a>`).join('')}</div>` : ''}
          ${conditions.length > 1 ? `<div class="bq-study-condition"><label for="bq-condition-select">出题方式</label><select id="bq-condition-select">${conditions.map(item => `<option value="${esc(item.case_id)}"${item.case_id === conditionId ? ' selected' : ''}>${esc(conditionOption(item))}</option>`).join('')}</select></div>` : ''}
          ${chain.length > 1 ? `<div class="bq-condition-origin">出法关联：${chain.map(item => item.case_id === conditionId ? `<span>${esc(conditionLabel(item, taxonomy))}</span>` : `<a href="${route(item.case_id)}">${esc(conditionLabel(item, taxonomy))}</a>`).join(' / ')}</div>` : ''}
          ${steps.length ? `<div class="bq-condition-steps"><span>这一条件下的题目</span><div id="bq-step-links">${[recordMap.get(conditionId), ...steps].filter(Boolean).map((item, index) => `<a href="${route(item.case_id)}" class="${item.case_id === id ? 'is-current' : ''}"${item.case_id === id ? ' aria-current="page"' : ''}>${esc(index === 0 ? '完整题目' : item.question)}</a>`).join('')}</div></div>` : ''}
        </div>
      </details>` : ''}
      <div class="bq-study-grid">
        <section class="bq-reading-sheet" aria-label="给定材料">
          <div class="bq-sheet-heading"><h2>给定材料</h2><span>${materials.length}份材料 · ${record.material_characters}字符</span></div>
          <div class="bq-evidence-focus" id="bq-evidence-focus" aria-live="polite" hidden></div>
          ${materials.length >= 5 || record.material_characters > 2000 ? `<form class="bq-material-tools" id="bq-material-tools"><label for="bq-material-jump">定位材料</label><select id="bq-material-jump"><option value="">选择材料</option>${materials.map((material, index) => `<option value="${index}">材料 ${index + 1} · ${esc(material.id)}</option>`).join('')}</select><label class="bq-material-search" for="bq-material-query">查找正文<input type="search" id="bq-material-query" autocomplete="off" placeholder="输入人物或关键词"></label><button type="submit">查找</button><button type="button" data-clear-search>清除</button><span id="bq-material-search-result" role="status"></span></form>` : ''}
          <div id="bq-detail-materials">${materials.map((material, index) => {
            const source = sourceMap.get(material.id);
            return `<section class="bq-material" id="bq-material-${index}" data-material-index="${index}"><div class="bq-material-head"><span class="bq-material-id">材料 ${index + 1}</span><span>${esc(material.id)}</span></div><p class="bq-material-text">${esc(material.text)}</p>${source ? `<details class="bq-source"><summary>原文与出处</summary><div class="bq-source-content"><p>${esc(chapterLabel(source.chapter))} · 原文用于溯源，不加入当前可用材料。</p>${source.original != null ? `<p class="bq-source-original">${esc(textValue(source.original))}</p>` : '<p>未登记原文。</p>'}${source.transformation ? `<p>已登记变换：${esc(textValue(source.transformation))}</p>` : ''}${jsonDisclosure('来源定位与变换记录', source)}</div></details>` : ''}</section>`;
          }).join('') || '<p class="bq-empty-materials">本记录不提供材料。</p>'}</div>
        </section>
        <aside class="bq-analysis-sheet" id="bq-analysis-pane" aria-label="参考与历史作答">
          <div class="bq-analysis-tabs" role="tablist" aria-label="选择对照内容"><button type="button" id="bq-reference-tab" class="is-current" role="tab" data-analysis="reference" aria-selected="true" aria-controls="bq-analysis-body">参考答案</button>${models.length ? `<button type="button" id="bq-history-tab" role="tab" data-analysis="history" aria-selected="false" aria-controls="bq-analysis-body">${record.run_status === 'technical_missing' ? '运行记录' : '历史原答'}</button>` : ''}</div>
          <div id="bq-analysis-body" role="tabpanel" aria-labelledby="bq-reference-tab"></div>
        </aside>
      </div>
      <footer class="bq-study-footer"><span>题目编号 <span id="bq-record-id">${esc(id)}</span></span><span>给定材料为现代文，原文可按材料查看。</span></footer>
      <details class="bq-record-provenance"><summary>来源与审核记录</summary><p>分类与分组不代表原著事实和多跳有效性已全部复审通过。统一格式后未重新实测。</p>${jsonDisclosure('参考、来源与审核登记', reference)}<button type="button" data-download-reference>下载当前参考记录</button></details>
      <nav class="bq-adjacent-cases" aria-label="相邻基础题">${baseIndex > 0 ? `<a href="${route(bases[baseIndex - 1].case_id)}"><span>上一道基础题</span>${esc(bases[baseIndex - 1].question)}</a>` : '<span></span>'}${baseIndex >= 0 && baseIndex + 1 < bases.length ? `<a href="${route(bases[baseIndex + 1].case_id)}"><span>下一道基础题</span>${esc(bases[baseIndex + 1].question)}</a>` : ''}</nav>
    </div>`;

  const page = container.querySelector('.bq-study-page');
  const body = page.querySelector('#bq-analysis-body');
  const inputById = new Map(materials.map((material, index) => [material.id, { material, index }]));
  const materialName = materialId => inputById.has(materialId) ? `材料 ${inputById.get(materialId).index + 1}` : materialId;
  const proofHtml = () => {
    const answer = reference.answer?.length ? textValue(reference.answer) : reference.answer_status === 'insufficient' ? '材料不足' : '未登记答案文本';
    const hasAlternatives = hasContent(reference.proof_witnesses) || hasContent(reference.proof_graph);
    let html = `<p class="bq-reference-answer">${esc(answer)}</p>`;
    if (reference.answer_order_matters === true) html += '<p class="bq-proof-note">答案按要求保留先后顺序。</p>';
    const evidenceHtml = (proof, index, label) => {
      const interactive = proof.material_ids.length > 0;
      const tag = interactive ? 'button' : 'div';
      return `<${tag}${interactive ? ` type="button" data-proof-index="${index}" aria-pressed="false"` : ''} class="bq-evidence-item"><span class="bq-evidence-order">${esc(label)}</span><span class="bq-evidence-copy"><span class="bq-evidence-claim">${esc(proof.claim.replace(/—has_father→|—父亲→/g, '的父亲是'))}</span>${interactive ? `<span class="bq-evidence-materials">${esc(proof.material_ids.map(materialName).join(' · '))}</span>` : ''}</span></${tag}>`;
    };
    if (referenceProof.length) html += `<h3 class="bq-proof-heading">${referenceProof.every(item => item.kind === 'review') ? '已登记的缺证说明' : '依据来自哪里'}</h3>${referenceProof[0].source !== 'proof' && !referenceProof.every(item => item.kind === 'review') ? '<p class="bq-proof-note">以下保留已登记证明见证中的步骤文字。</p>' : ''}<div class="bq-evidence-list">${referenceProof.map((proof, index) => evidenceHtml(proof, index, String(index + 1).padStart(2, '0'))).join('')}</div>`;
    else html += `<p class="bq-proof-note">${hasAlternatives ? '已保存其他形式的证明记录，可展开查看。' : '本记录未登记逐项参考依据。'}</p>`;
    if (proofQuotes.length) html += `<h3 class="bq-proof-heading">已登记引文</h3><p class="bq-proof-note">这些引文按原记录列出，未逐步配对。</p><div class="bq-evidence-list">${proofQuotes.map((quote, index) => evidenceHtml(quote, referenceProof.length + index, String(index + 1).padStart(2, '0'))).join('')}</div>`;
    html += `<p class="bq-answer-state">${reference.answer_status === 'answerable' ? '答案性质：可答' : reference.answer_status === 'insufficient' ? '答案性质：材料不足' : '答案性质未单列登记'}</p>`;
    if (hasContent(answerMetadata)) html += jsonDisclosure('答案等价形式与特殊要求', { answer_order_matters: reference.answer_order_matters, ...answerMetadata });
    if (hasAlternatives || hasContent(reference.proof_requirements) || hasContent(referenceProofRecord(reference).annotations)) html += jsonDisclosure('完整证明与要求', referenceProofRecord(reference));
    if (!models.length) html += '<p class="bq-model-empty">本题尚无历史作答</p>';
    return html;
  };
  const historyHtml = () => {
    const model = models[state.model];
    if (!model) return '<p class="bq-model-empty">本题尚无历史作答</p>';
    const parsed = parseResponse(model.original_response);
    const configModel = model.evidence?.configuration?.model;
    const mismatch = configModel && model.model && configModel !== model.model;
    let html = models.length > 1 ? `<label class="bq-model-picker" for="bq-run-select">历史运行<select id="bq-run-select">${models.map((item, index) => `<option value="${index}"${index === state.model ? ' selected' : ''}>${esc(item.model)} · ${esc(item.run_id)}</option>`).join('')}</select></label>` : '';
    html += `<p class="bq-analysis-eyebrow">${esc(mismatch ? '模型登记待核对' : model.model || '模型未登记')} · ${model.status === 'technical_missing' ? '技术缺失' : '历史作答'}</p>`;
    if (mismatch) html += `<p class="bq-proof-note">记录模型：${esc(model.model)}；运行配置：${esc(configModel)}。</p>`;
    if (reference.annotations?.question_revisions?.length) html += '<p class="bq-proof-note">本题问法已更新。下面是修改前的历史作答与判分，当前问法尚未重新实测。</p>';
    html += `<p class="bq-proof-note bq-run-id">${esc(model.run_id)}</p><p class="bq-source-links"><a href="#/result/${encodeURIComponent(id)}?result=${encodeURIComponent(model.result_id)}">展开单题结果与实验说明</a></p>`;
    const scores = model.scores || {};
    const names = { A: '答案', L: '证明', C: '完整要求' };
    const scoreKeys = Object.keys(names).filter(key => Object.hasOwn(scores, key));
    if (model.status !== 'technical_missing' && scoreKeys.length) html += `<div class="bq-score-row">${scoreKeys.map(key => `<span class="${scores[key] === 'P' ? 'pass' : scores[key] === 'F' ? 'fail' : ''}"><small>${names[key]}</small>${scores[key] === 'P' ? '通过' : scores[key] === 'F' ? '未通过' : scores[key] === 'NA' ? '不适用' : '待复核'}</span>`).join('')}</div>`;
    if (model.status === 'technical_missing') html += '<p class="bq-model-empty">此运行没有取得完整作答，保留为技术缺失，不计为语义答错。</p>';
    const answer = parsed?.answer ?? parsed?.answers;
    const brief = parsed?.brief ?? parsed?.brief_reason;
    if (answer != null) html += `<h3 class="bq-proof-heading">原答中的答案</h3><p class="bq-reference-answer">${esc(textValue(answer))}</p>`;
    if (brief != null) html += `<h3 class="bq-proof-heading">原答中的简短依据</h3><p class="bq-answer-reading">${esc(textValue(brief))}</p>`;
    const review = model.evidence?.review;
    const rationale = review && !Array.isArray(review) ? Object.entries(review).filter(([key, value]) => /(?:_reason|rationale|correction|finding|verdict|explanation)$/.test(key) && typeof value === 'string').map(([, value]) => value) : [];
    if (rationale.length) html += `<h3 class="bq-proof-heading">既有审核说明</h3>${[...new Set(rationale)].map(value => `<p class="bq-result-reason">${esc(value)}</p>`).join('')}`;
    const raw = model.original_response == null ? '没有可用原答' : typeof model.original_response === 'string' ? model.original_response : jsonText(model.original_response);
    html += `<details class="bq-original-output"${!parsed && model.original_response != null ? ' open' : ''}><summary>完整历史原答</summary><pre class="bq-model-response">${esc(raw)}</pre></details>`;
    html += jsonDisclosure('实际历史输入', model.original_input);
    html += jsonDisclosure('既有判分与审核记录', { scores, review: model.evidence?.review, approved_override: model.evidence?.approved_override, review_source: model.evidence?.review_source });
    html += jsonDisclosure('完整运行记录', model);
    html += '<p class="bq-proof-note">历史原答与裁决按原协议保留，统一格式后未重新实测。不合成跨协议总分；步骤评价不解释为重复采样成功率。</p>';
    html += '<button type="button" class="bq-text-action" data-download-model>下载当前运行记录</button>';
    return html;
  };
  const updateEvidence = () => {
    const proof = state.proof == null ? null : evidenceItems[state.proof];
    const ids = proof?.material_ids || [];
    page.querySelectorAll('.bq-material[data-material-index]').forEach(element => element.classList.toggle('is-evidence-match', ids.includes(materials[Number(element.dataset.materialIndex)].id)));
    page.querySelectorAll('[data-proof-index]').forEach(element => {
      const selected = Number(element.dataset.proofIndex) === state.proof;
      element.classList.toggle('is-current', selected); element.setAttribute('aria-pressed', String(selected));
    });
    const focus = page.querySelector('#bq-evidence-focus');
    focus.hidden = !proof;
    const focusLabel = proof?.source === 'proof_quotes' ? `引文 ${state.proof - referenceProof.length + 1}` : `依据 ${state.proof + 1}`;
    focus.innerHTML = proof ? `<span>正在核对${focusLabel} · ${esc(ids.map(materialName).join('、') || '未登记材料对应')}</span><button type="button" data-clear-proof>清除高亮</button>` : '';
  };
  const renderAnalysis = () => {
    body.innerHTML = state.analysis === 'history' ? historyHtml() : proofHtml();
    body.setAttribute('aria-labelledby', state.analysis === 'history' ? 'bq-history-tab' : 'bq-reference-tab');
    page.querySelectorAll('[data-analysis]').forEach(button => {
      const selected = button.dataset.analysis === state.analysis;
      button.classList.toggle('is-current', selected); button.setAttribute('aria-selected', String(selected));
    });
    updateEvidence();
  };
  const search = query => {
    state.query = query.trim();
    let matches = 0;
    materials.forEach((material, index) => {
      const paragraph = page.querySelector(`#bq-material-${index} .bq-material-text`);
      paragraph.innerHTML = matchedText(material.text, state.query);
      matches += paragraph.querySelectorAll('mark').length;
    });
    const status = page.querySelector('#bq-material-search-result');
    if (status) status.textContent = state.query ? `找到 ${matches} 处` : '';
    if (state.query && matches) page.querySelector('.bq-material-text mark')?.scrollIntoView({ block: 'center' });
  };

  page.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.analysis) { state.analysis = button.dataset.analysis; state.proof = null; renderAnalysis(); }
    if (button.hasAttribute('data-proof-index')) { const index = Number(button.dataset.proofIndex); state.proof = state.proof === index ? null : index; updateEvidence(); }
    if (button.hasAttribute('data-clear-proof')) { state.proof = null; updateEvidence(); }
    if (button.hasAttribute('data-clear-search')) { page.querySelector('#bq-material-query').value = ''; search(''); }
    if (button.hasAttribute('data-download-input')) downloadJson(`${id}.input.json`, input);
    if (button.hasAttribute('data-download-reference')) downloadJson(`${id}.reference.json`, reference);
    if (button.hasAttribute('data-download-model')) downloadJson(`${id}.${models[state.model].result_id}.json`, models[state.model]);
  });
  page.addEventListener('change', event => {
    if (event.target.id === 'bq-condition-select') navigate(route(event.target.value));
    if (event.target.id === 'bq-material-jump' && event.target.value !== '') page.querySelector(`#bq-material-${Number(event.target.value)}`)?.scrollIntoView({ block: 'start' });
    if (event.target.id === 'bq-run-select') { state.model = Number(event.target.value); renderAnalysis(); }
  });
  page.addEventListener('submit', event => {
    if (event.target.id === 'bq-material-tools') { event.preventDefault(); search(page.querySelector('#bq-material-query').value); }
  });
  page.addEventListener('toggle', event => {
    const details = event.target;
    if (details.open && details.dataset.jsonDisclosure && !details.dataset.loaded) {
      details.querySelector('pre').textContent = jsonText(storedJson.get(details.dataset.jsonDisclosure));
      details.dataset.loaded = 'true';
    }
  }, true);
  page.querySelector('.bq-analysis-tabs').addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    const buttons = [...page.querySelectorAll('[data-analysis]')];
    const index = buttons.indexOf(event.target); if (index < 0) return;
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length;
    event.preventDefault(); state.analysis = buttons[next].dataset.analysis; state.proof = null; renderAnalysis(); buttons[next].focus();
  });
  renderAnalysis();
}
