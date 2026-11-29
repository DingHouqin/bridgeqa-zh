import { esc, labelFor, roleLabel, recordStatus, downloadJson, downloadText } from './shared.js';

const PAGE_SIZE = 20;
const VIEWS = new Set(['questions', 'groups', 'all']);
const RUN_STATES = new Set(['completed', 'technical_missing', 'unrun']);
const ROLES = ['mother', 'variant', 'diagnostic', 'independent_step'];

export function readFilters(params = new URLSearchParams()) {
  const get = key => params.get(key) || '';
  const requestedPage = Number(get('page'));
  return {
    q: get('q'), direction: get('direction'), task: get('task'), group: get('group'),
    run: RUN_STATES.has(get('run')) ? get('run') : '',
    operation: get('operation'), role: ROLES.includes(get('role')) ? get('role') : '',
    view: VIEWS.has(get('view')) ? get('view') : 'questions', related: get('related') === '1',
    page: Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1
  };
}

export function filtersHash(state) {
  const params = new URLSearchParams();
  for (const key of ['q', 'direction', 'task', 'run', 'operation', 'group']) if (state[key]) params.set(key, state[key]);
  if (state.view !== 'questions') params.set('view', state.view);
  if (state.view === 'all' && state.role) params.set('role', state.role);
  if (state.related && state.view !== 'all') params.set('related', '1');
  if (state.page > 1) params.set('page', String(state.page));
  return '#/library' + (params.size ? '?' + params.toString() : '');
}

export function filterRecords(records, filters) {
  const tokens = String(filters.q || '').trim().toLocaleLowerCase().split(/\s+/u).filter(Boolean);
  const matchesText = record => {
    const haystack = [record.case_id, record.search_text || record.question || ''].join(' ').toLocaleLowerCase();
    return tokens.every(token => haystack.includes(token));
  };
  const families = new Map();
  for (const record of records) {
    const id = record.base_id || record.case_id;
    if (!families.has(id)) families.set(id, []);
    families.get(id).push(record);
  }
  const relatedMatches = new Map();
  const filtered = records.filter(record => {
    const all = filters.view === 'all';
    if (!all && record.role !== 'mother') return false;
    if (all && filters.role && record.role !== filters.role) return false;
    if (filters.group && record.group_id !== filters.group) return false;
    if (filters.direction && record.direction_id !== filters.direction) return false;
    if (filters.task && !(record.task_types || []).includes(filters.task)) return false;
    if (filters.run && record.run_status !== filters.run) return false;
    const family = families.get(record.base_id || record.case_id) || [record];
    if (filters.operation && !(all ? record.operation === filters.operation : family.some(item => item.operation === filters.operation))) return false;
    if (!tokens.length) return true;
    if (all || !filters.related) return matchesText(record);
    const matching = family.filter(matchesText);
    if (matching.length) relatedMatches.set(record.case_id, matching.filter(item => item.case_id !== record.case_id));
    return matching.length > 0;
  });
  const exactQuery = String(filters.q || '').trim().toLocaleLowerCase();
  const exactRecord = exactQuery ? records.find(record => record.case_id.toLocaleLowerCase() === exactQuery) || null : null;
  return { records: filtered, relatedMatches, exactRecord };
}

export function groupRecords(matchedBases, allRecords, taxonomyGroups = []) {
  const groupMap = new Map(taxonomyGroups.map(group => [group.id, group]));
  const byId = new Map(allRecords.map(record => [record.case_id, record]));
  const result = new Map();
  for (const record of matchedBases) {
    const groupId = record.group_id || record.case_id;
    if (!result.has(groupId)) {
      const source = groupMap.get(groupId) || { id: groupId, title: record.question, reason: '', base_case_ids: [record.case_id] };
      result.set(groupId, { ...source, matched: [], others: [] });
    }
    result.get(groupId).matched.push(record);
  }
  for (const group of result.values()) {
    const selected = new Set(group.matched.map(record => record.case_id));
    group.others = (group.base_case_ids || []).filter(id => !selected.has(id)).map(id => byId.get(id)).filter(record => record && record.role === 'mother');
  }
  return [...result.values()];
}

export function paginate(items, requestedPage = 1, pageSize = PAGE_SIZE) {
  const size = Number.isSafeInteger(pageSize) && pageSize > 0 ? pageSize : PAGE_SIZE;
  const pages = Math.max(1, Math.ceil(items.length / size));
  const page = Math.min(pages, Math.max(1, Number.isSafeInteger(requestedPage) ? requestedPage : 1));
  const start = (page - 1) * size;
  return { items: items.slice(start, start + size), page, pages, start, total: items.length };
}

export function exportSelection(matched, allRecords, includeRelated = false, allView = false) {
  const ids = new Set(matched.map(item => item.case_id));
  if (includeRelated && !allView) {
    const bases = new Set(matched.map(item => item.base_id || item.case_id));
    allRecords.forEach(item => {if (bases.has(item.base_id || item.case_id)) ids.add(item.case_id);});
  }
  return allRecords.filter(item => ids.has(item.case_id));
}

export async function mapLimited(items, mapper, concurrency = 6) {
  const result = new Array(items.length); let cursor = 0;
  await Promise.all(Array.from({length:Math.min(concurrency, items.length)},async()=>{
    while(cursor < items.length){const index=cursor++;result[index]=await mapper(items[index],index);}
  }));
  return result;
}

export function renderLibrary(container, { catalog, navigate, readJson, loadCase, params = new URLSearchParams() }) {
  const state = readFilters(params);
  const records = catalog.records;
  const taxonomy = catalog.taxonomy;
  const baseCount = records.filter(record => record.role === 'mother').length;
  const totalGroups = (taxonomy.groups || []).length;
  const roles = catalog.meta.roles || {};
  const options = dictionary => Object.entries(dictionary || {}).map(([key, value]) => '<option value="' + esc(key) + '">' + esc(typeof value === 'string' ? value : value.label || key) + '</option>').join('');
  container.innerHTML = '<section id="bq-library" aria-label="题库">' +
    '<div class="bq-page-title"><p class="bq-eyebrow">探索题库</p><h1>从一个完整问题开始</h1><p class="bq-lede">' + baseCount + '道基础题，归入' + totalGroups + '个相关题组。每道题的其他出法、检查题和拆分小题，按实际关联查看。</p></div>' +
    '<div class="bq-list-layout"><aside class="bq-filters" aria-label="题库筛选">' +
    '<div class="bq-filter-title">讲什么 <span id="bq-facet-count-label">基础题数</span></div><div id="bq-direction-filters"></div>' +
    '<div class="bq-filter-extra"><label for="bq-task-filter">要做什么</label><select id="bq-task-filter"><option value="">全部任务</option>' + options(taxonomy.task_types) + '</select>' +
    '<label for="bq-run-filter">本条历史作答</label><select id="bq-run-filter"><option value="">全部状态</option><option value="completed">有完整原答</option><option value="technical_missing">技术缺失</option><option value="unrun">未运行</option></select>' +
    '<details class="bq-more-filters"' + (state.operation || state.role ? ' open' : '') + '><summary>更多筛选</summary><label for="bq-operation-filter" id="bq-operation-label">包含哪些出法</label><select id="bq-operation-filter"><option value="">全部出法</option>' + options(taxonomy.operations) + '</select><div id="bq-role-filter-wrap" hidden><label for="bq-role-filter">记录角色</label><select id="bq-role-filter"><option value="">全部角色</option>' + ROLES.map(role => '<option value="' + role + '">' + esc(roleLabel(role)) + '</option>').join('') + '</select></div></details>' +
    '<button type="button" class="bq-text-action" id="bq-clear-filters">清除筛选</button></div></aside>' +
    '<div class="bq-results"><label class="bq-search"><input id="bq-search-input" type="search" placeholder="搜索问题、人物、材料或题目编号" aria-label="搜索问题、人物、材料或题目编号"></label>' +
    '<div class="bq-library-options"><label id="bq-related-search-label"><input type="checkbox" id="bq-related-search"> 也搜索其他出法、检查题和拆分小题</label></div>' +
    '<div class="bq-list-toolbar"><div class="bq-view-switch" aria-label="题库浏览方式"><button type="button" data-list-view="questions">逐题浏览</button><button type="button" data-list-view="groups">相关题组</button><button type="button" data-list-view="all">全部记录</button></div><span class="bq-library-scope">基础题 <strong>' + baseCount + '</strong> <span class="bq-muted"> / 全部记录 ' + records.length + '</span></span></div>' +
    '<div class="bq-sample-label" id="bq-list-count" role="status" aria-live="polite"></div><details class="bq-filter-download"><summary>下载当前筛选结果</summary><label id="bq-export-related-label"><input type="checkbox" id="bq-export-related"> 包含这些基础题的其他出法、检查题和拆分小题</label><p id="bq-export-count" role="status"></p><p class="bq-fine-note">清洁输入不含参考答案；参考与历史记录含答案侧信息。筛选说明单独下载，不写入模型输入。</p><div class="bq-inline-actions"><button type="button" class="bq-secondary" data-export="inputs">下载清洁输入</button><button type="button" class="bq-secondary" data-export="references">下载参考</button><button type="button" class="bq-secondary" data-export="models">下载历史记录</button><button type="button" class="bq-text-action" data-export="scope">下载筛选说明</button></div><p id="bq-export-status" role="status" aria-live="polite"></p></details><div id="bq-group-filter-note"></div><div id="bq-exact-record"></div><div id="bq-question-rows"></div><nav class="bq-pagination" id="bq-pagination" aria-label="题库分页"></nav>' +
    '<div class="bq-list-bottom"><span>' + baseCount + '道基础题 · ' + (roles.variant || 0) + '条其他出法 · ' + (roles.diagnostic || 0) + '条检查题 · ' + (roles.independent_step || 0) + '条拆分小题</span></div></div></div></section>';
  const root = container.firstElementChild;
  const $ = selector => root.querySelector(selector);
  const $$ = selector => [...root.querySelectorAll(selector)];
  const caseLink = (record, text = record.question, className = 'bq-question-title') => '<a class="' + className + '" href="#/case/' + encodeURIComponent(record.case_id) + '" data-open-case="' + esc(record.case_id) + '">' + esc(text) + '</a>';
  const save = () => {
    const hash = filtersHash(state);
    history.replaceState(null, '', hash);
    try { sessionStorage.setItem('bridgeqa.libraryHash', hash); } catch (_) { /* Storage is optional. */ }
  };
  const associatedLinks = record => {
    const counts = record.associated_counts || {};
    if (record.role !== 'mother') {
      const base = records.find(item => item.case_id === record.base_id);
      return base ? caseLink(base, '查看所属基础题', 'bq-parent-link') : '';
    }
    return [['variant', '其他出法'], ['diagnostic', '检查题'], ['independent_step', '拆分小题']].filter(([role]) => counts[role]).map(([role, label]) => '<a href="#/case/' + encodeURIComponent(record.case_id) + '?relations=1" data-open-case="' + esc(record.case_id) + '" data-open-relations="1">' + label + ' ' + counts[role] + '</a>').join('');
  };
  function matchedChildren(record, matching) {
    const hits = matching.get(record.case_id) || [];
    if (!hits.length) return '';
    const hitLink = hit => {
      const parent = hit.role === 'independent_step' ? records.find(item => item.case_id === hit.parent_id) : hit;
      const condition = String(parent?.condition || '');
      const length = condition.match(/(?:noise_)?(4000|16000|32000)(?:_character)?/);
      const position = condition.match(/evidence_(front|middle|back)/);
      const note = length && position ? length[1] + '字符 · 依据' + ({ front: '在前', middle: '居中', back: '在后' }[position[1]]) : labelFor(taxonomy.operations, hit.operation);
      return caseLink(hit, roleLabel(hit.role) + ' · ' + note + ' · ' + hit.question, 'bq-hit-link');
    };
    return '<div class="bq-associated-hits"><p>相关记录命中 ' + hits.length + ' 条</p>' + hits.slice(0, 3).map(hitLink).join('') + (hits.length > 3 ? '<details><summary>其余 ' + (hits.length - 3) + ' 条命中记录</summary>' + hits.slice(3).map(hitLink).join('') + '</details>' : '') + '</div>';
  }
  function rowHtml(record, matching) {
    const role = state.view === 'all' ? '<span class="bq-record-role">' + esc(roleLabel(record.role)) + '</span>' : '';
    return '<article class="bq-question-row"><div class="bq-row-top"><span class="bq-row-direction">' + esc(record.direction_label) + '</span><span class="bq-row-status">' + esc(recordStatus(record.run_status)) + '</span></div>' +
      role + caseLink(record) + '<p class="bq-row-tasks">要做什么 · ' + esc((record.task_types || []).map(key => labelFor(taxonomy.task_types, key)).join(' / ')) + '</p>' +
      (state.view === 'all' && record.role !== 'mother' ? '<p class="bq-row-tasks">出题方式 · ' + esc(labelFor(taxonomy.operations, record.operation)) + '</p>' : '') +
      '<div class="bq-row-bottom"><span>' + record.material_count + '份材料 · ' + record.material_characters + '字符</span><div class="bq-row-links">' + associatedLinks(record) + '</div></div>' + matchedChildren(record, matching) + '</article>';
  }
  function groupHtml(group, matching) {
    const matched = group.matched;
    if (matched.length === 1 && !group.others.length) return rowHtml(matched[0], matching);
    return '<article class="bq-group-row"><div class="bq-row-top"><span class="bq-row-direction">相关题组</span><span>命中 ' + matched.length + ' / 共 ' + (matched.length + group.others.length) + ' 道基础题</span></div><h2>' + esc(group.title) + '</h2>' +
      (group.reason ? '<p>' + esc(group.reason) + '</p>' : '') + '<a class="bq-text-action" href="#/group/' + encodeURIComponent(group.id) + '">查看题组与两题对照</a><div class="bq-group-matches">' + matched.map(record => '<div class="bq-group-question">' + caseLink(record) + '<p class="bq-row-tasks">' + esc(recordStatus(record.run_status)) + ' · ' + record.material_count + '份材料</p>' + matchedChildren(record, matching) + '</div>').join('') + '</div>' +
      (group.others.length ? '<details class="bq-unmatched-group"><summary>还有 ' + group.others.length + ' 道同组基础题未命中当前筛选</summary>' + group.others.map(record => caseLink(record, record.question, 'bq-hit-link')).join('') + '</details>' : '') + '</article>';
  }
  function syncControls() {
    $('#bq-search-input').value = state.q;
    $('#bq-task-filter').value = state.task;
    $('#bq-run-filter').value = state.run;
    $('#bq-operation-filter').value = state.operation;
    $('#bq-role-filter').value = state.role;
    $('#bq-related-search').checked = state.related;
  }
  function renderResults() {
    const all = state.view === 'all';
    $('#bq-facet-count-label').textContent = all ? '记录数' : '基础题数';
    $('#bq-direction-filters').innerHTML = [{ id: '', label: '全部内容', base_count: baseCount, record_count: records.length }, ...catalog.directions].map(direction => '<button type="button" class="bq-direction-filter' + (state.direction === direction.id ? ' is-current' : '') + '" data-filter-direction="' + esc(direction.id) + '" aria-pressed="' + String(state.direction === direction.id) + '"><span>' + esc(direction.label) + '</span><span>' + (all ? direction.record_count : direction.base_count) + '</span></button>').join('');
    $('#bq-role-filter-wrap').hidden = !all;
    $('#bq-related-search-label').hidden = all;
    $('#bq-operation-label').textContent = all ? '本条出题方式' : '包含哪些出法';
    $$('[data-list-view]').forEach(button => { const selected = button.dataset.listView === state.view; button.classList.toggle('is-current', selected); button.setAttribute('aria-pressed', String(selected)); });
    const filtered = filterRecords(records, state);
    updateExport();
    const groups = state.view === 'groups' ? groupRecords(filtered.records, records, taxonomy.groups) : [];
    const paging = paginate(state.view === 'groups' ? groups : filtered.records, state.page);
    state.page = paging.page;
    $('#bq-list-count').textContent = state.view === 'groups' ? '命中 ' + filtered.records.length + ' 道基础题，分属 ' + groups.length + ' 个题组' : '找到 ' + filtered.records.length + (all ? ' 条记录' : ' 道基础题');
    const selectedGroup = (taxonomy.groups || []).find(group => group.id === state.group);
    $('#bq-group-filter-note').innerHTML = state.group ? '<p class="bq-active-group">仅看题组：' + esc(selectedGroup?.title || state.group) + ' <button type="button" class="bq-text-action" data-clear-group>取消题组筛选</button></p>' : '';
    const exact = filtered.exactRecord;
    const exactIsShown = exact && filtered.records.some(record => record.case_id === exact.case_id);
    $('#bq-exact-record').innerHTML = exact && !exactIsShown ? '<div class="bq-exact-match"><span>题目编号精确匹配 · ' + esc(roleLabel(exact.role)) + '</span>' + caseLink(exact) + '</div>' : '';
    $('#bq-question-rows').innerHTML = paging.total ? paging.items.map(item => state.view === 'groups' ? groupHtml(item, filtered.relatedMatches) : rowHtml(item, filtered.relatedMatches)).join('') : '<div class="bq-empty-state"><h2>没有符合条件的' + (all ? '记录' : '基础题') + '</h2><p>可以缩短搜索词，或清除部分筛选。</p><button class="bq-secondary" type="button" data-reset-filters>清除筛选</button></div>';
    $('#bq-pagination').hidden = paging.total === 0;
    $('#bq-pagination').innerHTML = '<span>第 ' + paging.page + ' / ' + paging.pages + ' 页 · ' + (state.view === 'groups' ? '每页最多20个题组' : '每页最多20条') + '</span><div><button class="bq-secondary" type="button" data-page="' + (paging.page - 1) + '"' + (paging.page === 1 ? ' disabled' : '') + '>上一页</button><button class="bq-secondary" type="button" data-page="' + (paging.page + 1) + '"' + (paging.page === paging.pages ? ' disabled' : '') + '>下一页</button></div>';
    save();
  }
  function selection() {
    return exportSelection(filterRecords(records,state).records, records, $('#bq-export-related').checked, state.view==='all');
  }
  function updateExport() {
    const selected=selection();const counts={};selected.forEach(item=>counts[item.role]=(counts[item.role]||0)+1);
    $('#bq-export-related-label').hidden=state.view==='all';
    $('#bq-export-count').textContent=`导出全部命中结果，共${selected.length}条：${Object.entries(counts).map(([role,n])=>roleLabel(role)+' '+n).join(' · ') || '无记录'}。历史运行槽${selected.reduce((n,item)=>n+item.run_count,0)}个。`;
    $$('[data-export]').forEach(button=>button.disabled=selected.length===0);
    $('#bq-export-status').textContent='';
  }
  function reset() {
    Object.assign(state, { q: '', direction: '', task: '', run: '', operation: '', role: '', group: '', related: false, page: 1 });
    syncControls(); renderResults();
  }
  root.addEventListener('input', event => {
    if (event.target.id !== 'bq-search-input') return;
    state.q = event.target.value; state.page = 1; renderResults();
  });
  root.addEventListener('change', event => {
    if(event.target.id==='bq-export-related'){updateExport();return;}
    const fields = { 'bq-task-filter': 'task', 'bq-run-filter': 'run', 'bq-operation-filter': 'operation', 'bq-role-filter': 'role' };
    if (fields[event.target.id]) state[fields[event.target.id]] = event.target.value;
    else if (event.target.id === 'bq-related-search') state.related = event.target.checked;
    else return;
    state.page = 1; renderResults();
  });
  root.addEventListener('click', async event => {
    const button=event.target.closest('[data-export]');if(!button||button.disabled)return;
    const selected=selection(); const kind=button.dataset.export;
    const scope={filters:{...state},include_related:state.view!=='all'&&$('#bq-export-related').checked,record_count:selected.length,case_ids:selected.map(item=>item.case_id),source_hashes:catalog.source_hashes,note:'当前筛选的派生导出；不构成新的独立题库。输入对象保持六字段，未重新实测。'};
    if(kind==='scope'){downloadJson('bridgeqa-selection.json',scope);return;}
    const status=$('#bq-export-status');button.disabled=true;status.textContent=`正在准备${selected.length}条记录…`;
    try {
      const payloads=await mapLimited(selected,async item=>kind==='inputs'?readJson(`data/inputs/${encodeURIComponent(item.case_id)}.json`):loadCase(item.case_id));
      const output=kind==='inputs'?payloads:kind==='references'?payloads.map(item=>item.reference):payloads.flatMap(item=>item.model_results);
      if(!root.isConnected)return;
      downloadText(`bridgeqa-${kind}-${output.length}.jsonl`,output.map(item=>JSON.stringify(item)).join('\n')+(output.length?'\n':''));
      status.textContent=`已准备${output.length}条${kind==='inputs'?'清洁输入':kind==='references'?'参考记录':'历史运行记录'}，请查看浏览器下载。`;
    } catch(error){if(root.isConnected)status.textContent=`下载准备失败：${error.message}。可以重试。`;}
    finally {if(root.isConnected)button.disabled=false;}
  });
  root.addEventListener('click', event => {
    const link = event.target.closest('[data-open-case]');
    if (link) {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button > 0) return;
      event.preventDefault();
      navigate('#/case/' + encodeURIComponent(link.dataset.openCase) + (link.dataset.openRelations ? '?relations=1' : '')); return;
    }
    const button = event.target.closest('button'); if (!button) return;
    if (button.hasAttribute('data-filter-direction')) { state.direction = button.dataset.filterDirection; state.page = 1; renderResults(); }
    else if (button.hasAttribute('data-clear-group')) { state.group = ''; state.page = 1; renderResults(); }
    else if (button.dataset.listView) { state.view = button.dataset.listView; state.page = 1; renderResults(); }
    else if (button.hasAttribute('data-page') && !button.disabled) {
      state.page = Number(button.dataset.page); renderResults(); $('#bq-list-count').scrollIntoView({ block: 'start', behavior: 'auto' });
    } else if (button.id === 'bq-clear-filters' || button.hasAttribute('data-reset-filters')) reset();
  });
  syncControls(); renderResults();
}
