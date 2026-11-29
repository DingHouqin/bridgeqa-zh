import {esc, labelFor, recordStatus} from './shared.js';

export function groupMembers(catalog, groupId) {
  const groups = Array.isArray(catalog.taxonomy?.groups) ? catalog.taxonomy.groups : Object.values(catalog.taxonomy?.groups || {});
  const group = groups.find(item => item.id === groupId);
  if (!group) return null;
  const byId = new Map(catalog.records.map(record => [record.case_id, record]));
  return {group, records: group.base_case_ids.map(id => byId.get(id)).filter(record => record?.role === 'mother')};
}

export function renderGroup(container, {catalog, id, navigate}) {
  const found = groupMembers(catalog, id);
  if (!found) throw new Error('没有找到这个相关题组。');
  const {group, records} = found;
  document.title = `${group.title} · 相关题组 · BridgeQA`;
  const selected = new Set();
  container.innerHTML = `<article class="bq-group-page">
    <a class="bq-back" href="#/library?view=groups">返回题组列表</a>
    <header class="bq-group-heading"><p class="bq-eyebrow">相关题组 · ${records.length}道基础题</p><h1>${esc(group.title)}</h1><p class="bq-group-reason">${esc(group.reason)}</p><p class="bq-compare-note">组内问题分别保留自己的查询目标、材料和历史作答。浏览分组不等于独立样本或严格配对实验。</p></header>
    ${records.length > 1 ? `<div class="bq-group-compare-bar"><p id="bq-group-selection" role="status">选择两道基础题，比较问题和材料。</p><button type="button" class="bq-primary" id="bq-group-compare" disabled>对照所选两题</button></div>` : '<p class="bq-compare-note">本组目前只有一道基础题，可进入详情查看实际关联记录。</p>'}
    <div class="bq-group-members">${records.map((record, index) => {
      const counts = record.associated_counts || {};
      return `<section class="bq-group-member"><div class="bq-group-member-top"><span>${esc(record.direction_label)}</span><span>${esc(recordStatus(record.run_status))}</span></div><h2><a href="#/case/${encodeURIComponent(record.case_id)}">${esc(record.question)}</a></h2><p class="bq-compare-note">${esc((record.task_types || []).map(type => labelFor(catalog.taxonomy.task_types, type)).join(' / '))}</p><p class="bq-compare-note">${record.material_count}份材料 · ${record.material_characters}字符${counts.variant ? ` · 其他出法${counts.variant}条` : ''}${counts.diagnostic ? ` · 检查题${counts.diagnostic}条` : ''}${counts.independent_step ? ` · 拆分小题${counts.independent_step}条` : ''}</p><div class="bq-group-member-actions"><a href="#/case/${encodeURIComponent(record.case_id)}">阅读完整题目</a>${counts.variant || counts.diagnostic || counts.independent_step ? `<a href="#/case/${encodeURIComponent(record.case_id)}?relations=1">查看关联记录</a>` : ''}${records.length > 1 ? `<label for="bq-group-pick-${index}"><input id="bq-group-pick-${index}" type="checkbox" value="${esc(record.case_id)}" data-compare-choice> 加入两题对照</label>` : ''}</div></section>`;
    }).join('')}</div>
  </article>`;
  if (records.length < 2) return;
  const button = container.querySelector('#bq-group-compare');
  container.addEventListener('change', event => {
    if (!event.target.matches('[data-compare-choice]')) return;
    if (event.target.checked && selected.size < 2) selected.add(event.target.value);
    else { selected.delete(event.target.value); event.target.checked = false; }
    container.querySelectorAll('[data-compare-choice]').forEach(checkbox => { checkbox.disabled = selected.size === 2 && !selected.has(checkbox.value); });
    button.disabled = selected.size !== 2;
    container.querySelector('#bq-group-selection').textContent = `已选择${selected.size}道基础题${selected.size === 2 ? '，可以开始对照。' : '，还需选择' + (2 - selected.size) + '道。'}`;
  });
  button.addEventListener('click', () => {
    if (selected.size !== 2) return;
    const [left, right] = [...selected];
    navigate(`#/compare?left=${encodeURIComponent(left)}&right=${encodeURIComponent(right)}`);
  });
}
