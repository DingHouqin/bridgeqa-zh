import {esc, textValue, roleLabel, downloadJson} from './shared.js';
import {referenceItems} from './detail.js';

const ROLE_ORDER = ['mother', 'variant', 'diagnostic', 'independent_step'];
const SCORE_NAMES = {
  A:'答案与作答状态', L:'外显证明', C:'完整输出合同',
  status_correct:'作答状态是否正确', final_answer_semantically_correct:'最终答案是否正确',
  proof_supported_by_actual_member:'证明是否受当前材料支持', all_quotes_located:'引文是否定位成功',
  semantic_task_success:'语义任务是否完成', unresolved_dispute:'是否存在未决争议',
  status:'作答状态', final_answer:'最终答案', last_step_conclusion:'最后一步结论',
  proof_and_observable_steps_completeness:'证明与可见步骤的完整性',
  'pass^5':'完整目标成功', 'pass@5':'连续推进深度', 'pass@1':'独立单跳准确率',
};
const VALUE_NAMES = {P:'通过',F:'未通过',U:'待复核',NA:'不适用',not_applicable:'不适用',not_run:'该项未运行',needs_review:'待复核',determined:'已确定'};
const REASON_NAMES = {
  'Only P01 main serial parents receive a linear-prefix scalar; other operation nodes stay separate.':'本协议只对指定的完整串行任务计算连续前缀；其他操作节点分别保留。',
  'nonlinear operation states only':'本题保留非线性操作的状态，不使用线性前缀指标。',
};
const FRACTION = value => value && Number.isFinite(value.numerator) && Number.isFinite(value.denominator) && value.denominator > 0 ? `${value.numerator}/${value.denominator}` : null;
const json = value => JSON.stringify(value, null, 2);
const caseLink = id => '#/case/' + encodeURIComponent(id);
const runLink = id => '#/run/' + encodeURIComponent(id);
const resultLink = (caseId,runId) => '#/result/' + encodeURIComponent(caseId) + '?run=' + encodeURIComponent(runId);
const hasContent = value => value != null && (typeof value !== 'object' || Object.keys(value).length > 0);

export function scoreName(key) { return SCORE_NAMES[key] || key; }
export function scoreValue(key, value) {
  if (value == null) return '未登记';
  if (typeof value === 'boolean') return key === 'unresolved_dispute' ? (value ? '有未决争议' : '无未决争议') : value ? '是' : '否';
  if (typeof value !== 'object') return VALUE_NAMES[value] || String(value);
  const state = VALUE_NAMES[value.status] || value.status || '已登记';
  if (['not_run','not_applicable'].includes(value.status)) return state + (value.reason ? ` · ${REASON_NAMES[value.reason] || value.reason}` : '');
  const fraction = FRACTION(value.score);
  const lower = FRACTION(value.lower_bound), upper = FRACTION(value.upper_bound);
  if (fraction) return `${fraction} · ${state}`;
  if (lower && upper) return `${state} · 已存下界 ${lower}，上界 ${upper}`;
  return `${state} · 未登记确定值`;
}

export function judgmentSummary(record) {
  if (record.status === 'technical_missing') return {key:'technical_missing',label:'技术缺失'};
  if (record.status !== 'completed') return {key:'unrun',label:'未运行'};
  const scores = record.scores || {};
  const values = Object.values(scores);
  const pending = scores.unresolved_dispute === true || values.some(value => value === 'U' || value?.status === 'needs_review');
  const failed = Object.entries(scores).some(([key,value]) => value === 'F' || ['确定错误','不通过','不完整','错误'].includes(value) || (value === false && key !== 'unresolved_dispute') || (key === 'pass^5' && value?.status==='determined' && value.score?.numerator===0));
  if (pending) return {key:'pending',failed,pending,label:failed?'有原答，含未通过与待复核判断':'有原答，部分判断待复核'};
  if (failed) return {key:'failed',failed,pending,label:'有原答，含未通过判断'};
  return {key:'completed',failed,pending,label:'有完整原答'};
}

export function originalInputParts(model) {
  const input = model.original_input;
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {available:false,question:'未保存可直接排版的历史输入',materials:[],requirements:[],raw:input};
  const source = Array.isArray(input.materials) ? input.materials : Array.isArray(input.contexts) ? input.contexts : null;
  const supported=source!==null && typeof input.question==='string' && source.every(item=>item && typeof item.text==='string' && (item.id!=null || item.context_id!=null));
  return {available:supported,question:input.question || '未登记历史问题文本',materials:supported?source.map(item=>({id:item.id ?? item.context_id,text:item.text})):[],
    requirements:[['instruction','作答说明'],['answer_policy','回答要求'],['output_contract','输出要求'],['output_schema','输出结构']].filter(([key])=>input[key]!=null).map(([key,label])=>({key,label,value:input[key]})),raw:input};
}

export function selectResult(payload, runId) {
  return (payload.model_results || []).find(item => item.run_id === runId) || null;
}

export function modelIdentity(model) {
  const configured = model.evidence?.configuration?.model;
  return configured && model.model && configured !== model.model
    ? {label:'模型登记待核对',note:`记录模型：${model.model}；运行配置：${configured}。`}
    : {label:model.model || '模型未登记',note:''};
}

export function readableReviews(model) {
  const result = [];
  const sources = [['review','既有审核'],['root_post_review','批准审核'],['independent_post_review','独立审核']];
  const labels = {A_reason:'答案判断',L_reason:'证明判断',C_reason:'合同判断',semantic_reason:'语义判断',contract_reason:'合同判断',root_reason:'批准理由',endpoint_rationale:'目标完成情况',core_error:'错误说明',correction:'审核中的纠正说明',proof_diagnostic:'证明检查',reason:'判分理由',root_verified:'批准核查'};
  for (const [field,source] of sources) {
    const review = model.evidence?.[field];
    if (!review || typeof review !== 'object') continue;
    for (const [key,value] of Object.entries(review)) {
      if (typeof value === 'string' && (/^(?:A_reason|L_reason|C_reason|semantic_reason|contract_reason|root_reason|endpoint_rationale|core_error|correction|proof_diagnostic|reason|root_verified)$/.test(key))) result.push({source,label:labels[key]||key,text:value});
      if (key === 'reasons' && value && typeof value === 'object') for (const [k,v] of Object.entries(value)) if(typeof v==='string')result.push({source,label:scoreName(k),text:v});
    }
  }
  return result;
}

export function filterRunRecords(records, {query='',role='',status=''}={}) {
  const q=query.trim().toLocaleLowerCase();
  return records.filter(record=>(!role || record.current_role === role) && (!q || `${record.question}\n${record.case_id}`.toLocaleLowerCase().includes(q)) && (!status || (status==='completed' ? record.status==='completed' : status==='failed'?judgmentSummary(record).failed:judgmentSummary(record).key===status)));
}

function scoreClass(key,value) {
  if(value === 'F' || ['确定错误','不通过','不完整','错误'].includes(value) || value===false && key!=='unresolved_dispute' || key==='pass^5' && value?.status==='determined' && value.score?.numerator===0)return 'is-failed';
  if(value==='U' || value?.status==='needs_review' || key==='unresolved_dispute' && value===true)return 'is-pending';
  return '';
}
function scoreCards(model) {
  if(model.status==='technical_missing')return '<p class="bqm-notice">没有可用原答，不能将保存的未决范围显示为答错或 0 分。</p>';
  const entries=Object.entries(model.scores||{});
  if(!entries.length)return '<p class="bqm-note">本条未登记批准判分。</p>';
  return `<div class="bqm-score-grid">${entries.map(([key,value])=>`<div class="bqm-score ${scoreClass(key,value)}"><span>${esc(scoreName(key))}</span><strong>${esc(scoreValue(key,value))}</strong><small>原指标 ${esc(key)}</small></div>`).join('')}</div>`;
}
function scrollControls(container) {
  container.querySelectorAll('[data-jump]').forEach(button=>button.addEventListener('click',()=>{
    const section=container.querySelector('#'+button.dataset.jump);
    section?.scrollIntoView({block:'start',behavior:'smooth'});section?.focus({preventScroll:true});
  }));
}
function jsonDisclosures(container, store) {
  container.addEventListener('toggle',event=>{
    const details=event.target;
    if(details.open && details.dataset.modelJson && !details.dataset.loaded){details.querySelector('pre').textContent=json(store.get(details.dataset.modelJson));details.dataset.loaded='1';}
  },true);
}
function jsonFactory(store) {
  return (label,value,cls='')=>{
    const id=String(store.size+1);store.set(id,value);
    return `<details class="bqm-disclosure ${cls}" data-model-json="${id}"><summary>${esc(label)}</summary><pre class="bqm-raw"></pre></details>`;
  };
}

export async function renderModels(container, context) {
  const research=await context.readJson('data/research.json');
  if(!container.isConnected)return;
  document.title='模型实测 · BridgeQA';
  const t=research.totals;
  container.innerHTML=`<article class="bqm-page">
    <header class="bqm-header"><p class="bq-eyebrow">模型实测</p><h1>看实际回答，也看判分依据</h1><p class="bqm-lede">按每次运行的材料与协议阅读历史作答。统一格式后尚未重新实测。</p></header>
    <dl class="bqm-stats"><div><dt>完整历史作答</dt><dd>${t.completed}<small>份</small></dd></div><div><dt>技术缺失</dt><dd>${t.technical_missing}<small>条</small></dd></div><div><dt>未运行记录</dt><dd>${t.unrun}<small>条</small></dd></div><div><dt>历史运行组</dt><dd>${research.runs.length}<small>组</small></dd></div></dl>
    <p class="bqm-note">在库 ${t.records} 条记录中，${t.slots} 条有历史运行槽。这里只合计运行状态，不合成跨协议总分或模型排名。</p>
    <section class="bqm-section"><div class="bqm-section-head"><h2>选择一组历史运行</h2><a href="#/methods">如何理解评分</a></div><div class="bqm-run-grid">${research.runs.map(run=>`<a class="bqm-run-card" href="${runLink(run.id)}"><h3>${esc(run.title)}</h3><p>${esc(run.purpose)}</p><div class="bqm-run-meta"><span>${run.completed} 份完整原答${run.technical_missing?` · ${run.technical_missing} 个技术缺失`:''}</span><span>${esc(run.model_conflicts?.length?'含模型登记待核对':run.models.join(' / '))}</span></div><span class="bqm-card-action">查看本组记录</span></a>`).join('')}</div></section>
    <section class="bqm-section"><h2>哪些记录已有作答</h2><p class="bqm-note">这里使用当前题库角色。重新分类不改写历史实验的样本身份和判分。</p><div class="bqm-table-wrap"><table class="bqm-table"><thead><tr><th scope="col">当前角色</th><th scope="col">完整原答</th><th scope="col">技术缺失</th><th scope="col">未运行</th></tr></thead><tbody>${research.coverage.map(row=>`<tr><th scope="row">${esc(row.label||roleLabel(row.role))}</th><td>${row.completed}</td><td>${row.technical_missing}</td><td>${row.unrun}</td></tr>`).join('')}</tbody></table></div></section>
    <footer class="bqm-notice">${(research.limitations||[]).map(value=>`<p>${esc(value)}</p>`).join('')}</footer>
  </article>`;
}

function metricTable(metrics) {
  return metrics.map(metric=>`<section class="bqm-metric"><h3>${esc(metric.label)} <small>${esc(metric.key)}</small></h3><p>${esc(metric.scope)}</p><p class="bqm-note">本组完整原答范围：${metric.denominator} 条${metric.technical_missing_excluded?`；技术缺失 ${metric.technical_missing_excluded} 条单列排除`:''}。${metric.missing_count?`未登记 ${metric.missing_count} 条。`:''}${metric.score_missing_count?`有指标记录但无确定数值 ${metric.score_missing_count} 条，按未决或不适用状态保留。`:''}</p><ul class="bqm-distribution">${metric.value_counts.map(item=>`<li><span>${esc(scoreValue(metric.key,item.value))}</span><strong>${item.count}<small> 条</small></strong></li>`).join('')}</ul></section>`).join('');
}

export async function renderRun(container,context) {
  const research=await context.readJson('data/research.json');
  const summary=research.runs.find(run=>run.id===context.id);
  if(!summary)throw new Error('没有找到这组历史运行。');
  const run=await context.readJson(summary.path);
  if(!container.isConnected)return;
  document.title=`${run.title} · 模型实测 · BridgeQA`;
  const store=new Map(),disclosure=jsonFactory(store);
  const query=context.params.get('q')||'',role=context.params.get('role')||'',status=context.params.get('status')||'';
  const records=filterRunRecords(run.records,{query,role,status});
  container.innerHTML=`<article class="bqm-page">
    <div class="bqm-top"><a href="#/models">全部历史运行</a><button class="bq-secondary" type="button" data-run-download>下载本组目录与判分</button></div>
    <header class="bqm-header"><p class="bq-eyebrow">历史实验</p><h1>${esc(run.title)}</h1><p class="bqm-lede">${esc(run.purpose)}</p><p class="bqm-note">${esc(run.model_conflicts?.length?'含模型登记待核对':run.models.join(' / '))} · ${run.completed} 份完整原答${run.technical_missing?` · ${run.technical_missing} 个技术缺失`:''}</p></header>
    <nav class="bqm-jumps" aria-label="本组内容"><button type="button" data-jump="bqm-run-records">逐题结果</button><button type="button" data-jump="bqm-run-metrics">本组判分</button><button type="button" data-jump="bqm-run-protocol">协议与限制</button></nav>
    <section class="bqm-section" id="bqm-run-protocol" tabindex="-1"><h2>当时怎样运行</h2><p>${esc(textValue(run.protocol))}</p><p class="bqm-note">当前关联记录 ${run.slots} 条：${ROLE_ORDER.filter(k=>run.role_counts[k]).map(k=>`${roleLabel(k)} ${run.role_counts[k]}`).join('，')}。当前保留范围不等于当时整批实验的统计分母。</p><details class="bqm-disclosure"><summary>运行身份与已知限制</summary><p class="bqm-run-id">${esc(run.run_id)}</p>${(run.limits||[]).map(value=>`<p>${esc(value)}</p>`).join('')}${(run.model_conflicts||[]).map(row=>`<p>模型登记待核对：记录模型 ${esc(row.declared_model)}；配置模型 ${esc(row.configured_model)}。<a href="${resultLink(row.case_id,run.id)}">查看该运行槽</a></p>`).join('')}</details></section>
    <section class="bqm-section" id="bqm-run-metrics" tabindex="-1"><h2>这组记录的已有判分</h2><p class="bqm-note">按顶层批准判分逐值计数，保留每个指标的定义和适用范围。这是当前在库记录的分布，不是重新判分，也不外推为模型能力。</p><div class="bqm-metrics">${metricTable(run.metrics||[])||'<p>本组未登记可汇总的判分字段；请逐题阅读原记录。</p>'}</div></section>
    <section class="bqm-section" id="bqm-run-records" tabindex="-1"><h2>逐题结果</h2><form class="bqm-filters" id="bqm-run-filter"><label class="bqm-search">查找问题或题号<input type="search" name="q" value="${esc(query)}" placeholder="输入人物、问题或题号"></label><label>当前角色<select name="role"><option value="">全部角色</option>${ROLE_ORDER.map(key=>`<option value="${key}"${role===key?' selected':''}>${roleLabel(key)}</option>`).join('')}</select></label><label>记录状态<select name="status">${[['','全部状态'],['completed','有完整原答'],['technical_missing','技术缺失'],['pending','含待复核判断'],['failed','含未通过判断']].map(([key,label])=>`<option value="${key}"${status===key?' selected':''}>${label}</option>`).join('')}</select></label><button type="submit" class="bq-secondary">筛选</button><a href="${runLink(run.id)}">清除</a></form><p class="bqm-note" role="status">显示 ${records.length} / ${run.records.length} 条；上方判分仍指本组全部保留记录。</p><div class="bqm-results">${records.map(record=>`<article class="bqm-result-row"><div><p class="bqm-note">${esc(roleLabel(record.current_role))} · ${esc(record.model_conflict?'模型登记待核对':record.model)}</p><h3><a href="${resultLink(record.case_id,run.id)}">${esc(record.question)}</a></h3><p class="bqm-status ${judgmentSummary(record).key==='technical_missing'?'is-pending':''}">${esc(judgmentSummary(record).label)}</p></div><div class="bqm-row-actions"><a href="${resultLink(record.case_id,run.id)}">阅读历史原答</a><a href="${caseLink(record.case_id)}">当前题目</a></div></article>`).join('')||'<p class="bqm-empty">没有匹配记录。请缩小筛选范围或清除条件。</p>'}</div></section>
    ${disclosure('本组目录与原始指标分布',run)}
  </article>`;
  scrollControls(container);jsonDisclosures(container,store);
  container.querySelector('#bqm-run-filter').addEventListener('submit',event=>{
    event.preventDefault();const data=new FormData(event.currentTarget),params=new URLSearchParams();
    for(const key of ['q','role','status'])if(data.get(key)?.trim())params.set(key,data.get(key).trim());
    context.navigate(runLink(run.id)+(params.size?'?'+params.toString():''));
  });
  container.querySelector('[data-run-download]').addEventListener('click',()=>downloadJson(`${run.id}.run-index.json`,run));
}

export async function renderResult(container,context) {
  const [research,payload]=await Promise.all([context.readJson('data/research.json'),context.loadCase(context.id)]);
  if(!container.isConnected)return;
  const wanted=context.params.get('run');
  const resultId=context.params.get('result');
  const selected=resultId?(payload.model_results||[]).find(item=>item.result_id===resultId):null;
  if(resultId&&!selected)throw new Error('本题没有指定的历史结果。');
  const run=wanted?research.runs.find(item=>item.id===wanted||item.run_id===wanted):selected?research.runs.find(item=>item.run_id===selected.run_id):research.runs.find(item=>item.case_ids.includes(context.id));
  if(wanted&&!run)throw new Error('没有找到指定历史运行。');
  const model=selected&&run?.run_id===selected.run_id?selected:run?selectResult(payload,run.run_id):null;
  if(selected&&model?.result_id!==selected.result_id)throw new Error('指定的结果与历史运行不一致。');
  if(!model){
    if(run)throw new Error('本题不属于指定历史运行。');
    document.title='暂无历史作答 · BridgeQA';
    container.innerHTML=`<article class="bqm-page"><a href="${caseLink(context.id)}">返回当前题目</a><header class="bqm-header"><h1>暂无历史作答</h1><p>${esc(payload.input.question)}</p></header><p>本条没有历史运行记录，不计为答错或 0 分。</p></article>`;return;
  }
  const input=originalInputParts(model),identity=modelIdentity(model),store=new Map(),disclosure=jsonFactory(store);
  const raw=model.original_response==null?'没有可用原答':typeof model.original_response==='string'?model.original_response:json(model.original_response);
  const reviews=readableReviews(model),proof=referenceItems(payload.reference);
  const e=model.evidence||{};
  const reviewRecord=Object.fromEntries(['review','root_post_review','independent_post_review','approved_override','review_source'].filter(key=>hasContent(e[key])).map(key=>[key,e[key]]));
  const quoteChecks=e.review?.raw_quote_checks;
  document.title=`${input.question} · 历史作答 · BridgeQA`;
  container.innerHTML=`<article class="bqm-page bqm-result-page">
    <div class="bqm-top"><a href="${runLink(run.id)}">${esc(run.title)}</a><div><a href="${caseLink(context.id)}">当前题目</a><button type="button" class="bq-secondary" data-result-download>下载完整运行记录</button></div></div>
    <header class="bqm-header"><p class="bq-eyebrow">${esc(identity.label)} · ${esc(judgmentSummary(model).label)}</p><h1>${esc(input.question)}</h1><p class="bqm-note">这是本次运行保存的历史输入与原答；统一格式后未重新实测。</p>${identity.note?`<p class="bqm-notice">${esc(identity.note)}</p>`:''}${payload.reference.annotations?.question_revisions?.length?'<p class="bqm-notice">当前题目已修改问法；本页保留修改前的实际输入、原答与判分，当前问法尚未重新实测。</p>':''}</header>
    <nav class="bqm-jumps" aria-label="单题结果内容"><button type="button" data-jump="bqm-result-content">输入与原答</button><button type="button" data-jump="bqm-result-judgment">批准判分与理由</button><button type="button" data-jump="bqm-result-reference">参考依据</button></nav>
    <section class="bqm-result-pair" id="bqm-result-content" tabindex="-1">
      <div class="bqm-input"><div class="bqm-column-heading"><h2>当时实际输入</h2><span>${input.available?`${input.materials.length} 份材料`:'查看原始结构'}</span></div>${input.requirements.length?`<details class="bqm-disclosure"><summary>当时的作答要求</summary>${input.requirements.map(item=>`<h3>${esc(item.label)}</h3>${typeof item.value==='string'?`<p>${esc(item.value)}</p>`:`<pre class="bqm-raw">${esc(json(item.value))}</pre>`}`).join('')}</details>`:''}<div class="bqm-input-materials">${input.materials.map((m,i)=>`<section><h3>材料 ${i+1} <small>${esc(m.id)}</small></h3><p>${esc(textValue(m.text))}</p></section>`).join('')||`<p>${input.available?'本次历史输入不提供材料。':'历史输入未采用可直接排版的已知结构，请查看完整原记录。'}</p>`}</div>${disclosure('完整历史输入原记录',model.original_input)}</div>
      <div class="bqm-output"><div class="bqm-column-heading"><h2>完整历史原答</h2><span>保持原样</span></div>${model.status==='technical_missing'?'<p class="bqm-notice">此运行未取得完整作答。技术缺失单列，不作为语义错误。</p>':''}<pre class="bqm-raw bqm-original-response">${esc(raw)}</pre></div>
    </section>
    <section class="bqm-section" id="bqm-result-judgment" tabindex="-1"><h2>既有批准判分</h2><p class="bqm-note">以下读取本记录顶层判分；审核过程中的旧分数不覆盖批准结果。<a href="#/methods">了解指标含义</a></p>${scoreCards(model)}${Object.keys(model.scores||{}).some(key=>key.startsWith('pass'))?'<p class="bqm-notice">这里的 pass 标签是项目历史逐跳指标，不表示同一道题采样五次。完整目标、连续推进与独立小题按本次协议分别解释。</p>':''}<div class="bqm-review-list">${reviews.map(item=>`<section><h3>${esc(item.label)} <small>${esc(item.source)}</small></h3><p>${esc(item.text)}</p></section>`).join('')||'<p class="bqm-note">可阅读下方已保存审核原件中的逐项记录。</p>'}</div>${Array.isArray(quoteChecks)&&quoteChecks.length?`<details class="bqm-disclosure"><summary>已存引文核查（${quoteChecks.length} 条）</summary><p class="bqm-note">逐字存在与能否支撑推论是两项检查。这里保留历史核查结果。</p>${quoteChecks.map(check=>`<section class="bqm-quote-check"><p>${esc(check.material_id||check.context_id||'引文')}</p><blockquote>${esc(check.quote||'未登记引文文本')}</blockquote><p>连续原文匹配：${check.continuous_current_substring===true?'是':check.continuous_current_substring===false?'否':'未登记'}</p></section>`).join('')}</details>`:''}${disclosure('完整审核理由、逐步判断与引用核查',reviewRecord)}${disclosure('原始批准判分字段',model.scores)}</section>
    <section class="bqm-section" id="bqm-result-reference" tabindex="-1"><h2>核对参考</h2><details class="bqm-disclosure"><summary>展开本条参考答案与依据</summary><p class="bqm-reference-answer">${esc(payload.reference.answer?.length?textValue(payload.reference.answer):payload.reference.answer_status==='insufficient'?'材料不足':'未登记答案文本')}</p>${proof.map(item=>`<p>${esc(item.claim)}${item.material_ids.length?` <small>（${esc(item.material_ids.join('、'))}）</small>`:''}</p>`).join('')||'<p>本条没有可直接排版的逐项证明，请查看参考原记录。</p>'}<p class="bqm-note">参考使用现行材料编号；历史输入可能使用不同字段或编号，不能据编号相同推定相同内容。</p><a href="${caseLink(context.id)}">在当前题目中核对材料</a></details>${disclosure('完整参考记录',payload.reference)}</section>
    <footer class="bqm-section"><h2>运行与来源</h2><p class="bqm-run-id">${esc(run.run_id)}</p><p class="bqm-note">题目 ${esc(context.id)} · 结果 ${esc(model.result_id)}。原答未修复，也未从参考中补证。</p>${disclosure('完整运行记录与来源证据',model)}</footer>
  </article>`;
  scrollControls(container);jsonDisclosures(container,store);
  container.querySelector('[data-result-download]').addEventListener('click',()=>downloadJson(`${context.id}.${model.result_id}.json`,model));
}
