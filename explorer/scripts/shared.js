const $ = s => document.querySelector(s)
const main = $('main')
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const num = x => x.toLocaleString('en-US')
const hardTypes = ['narrative_link','paired_records','round_matching','dated_parcels']
const statusText = {answerable:'可作答',insufficient:'证据不足',conflict:'记录冲突',ambiguous:'存在多解'}
const fields = {answer_ok:'内容正确',status_ok:'可答状态',support_ok:'证据充分',located:'引文定位'}
const isHard = q => hardTypes.includes(q.experiment)
const byKey = (arr,key) => Object.fromEntries(arr.map(x => [x[key],x]))
const tick = (ok,name) => `<span class="${ok?'good':'bad'}">${ok?'✓':'×'} &nbsp;${name || (ok?'通过':'未通过')}</span>`
const title = q => q.title || themes[q.theme]?.title || q.question
const label = id => experiments[id].label
const link = (url,text,cls='') => `<a href="${esc(url)}" class="${cls}">${text}</a>`
const go = (url,text,cls='jump') => link(url,text+'<span aria-hidden="true"> →</span>',cls)
function url(path,opts={}) {
  const search = new URLSearchParams()
  for(const [key,v] of Object.entries(opts)) if(v!=null && v!=='') search.set(key,v)
  return '#/'+path+(search.size?'?'+search:'')
}
const here = changes => url(path,{...params,...changes})
const option = (value,name,current) => `<option value="${esc(value)}" ${String(value)===String(current)?'selected':''}>${esc(name)}</option>`
const select = (name,options,value,tip) => `<label class="select"><select aria-label="${tip}" data-select="${name}">${options.map(([k,v])=>option(k,v,value)).join('')}</select></label>`
const crumbs = items => `<div class="crumbs">${items.map(([name,to])=>to?link(to,esc(name)):esc(name)).join('<i>/</i>')}</div>`
const modelSelect = i => select('model',runs.map((s,id)=>[id,s]),i,'模型版本')
const banner = (heading,sub,art) => `<div class="banner"><div><h1>${heading}</h1><p>${sub}</p></div><div class="art ${art}"></div></div>`
const search = placeholder => `<form class="search" role="search"><input name="query" type="search" value="${esc(params.query)}" aria-label="${placeholder}" placeholder="${placeholder}"><button aria-label="搜索"></button></form>`
const tabs = items => `<div class="tabs">${items.map(([s,u,on])=>link(u,esc(s),on?'on':'')).join('')}</div>`
const choice = (s,n,u,on) => link(u,`<span>${esc(s)}</span><span>${n}</span>`,on?'choice selected':'choice')
const blank = text => `<p class="empty">${text}</p>`
const listSize = 5
function paginate(rows,unit='题') {
  const max = Math.ceil(rows.length/listSize)
  const page = Math.max(1, Math.min(Number(params.page)||1,max))
  const start = (page-1)*listSize
  const nav = (p,text) => p<1||p>max ? `<span class="disabled">${text}</span>` : link(here({page:p}),text,page===p?'active':'')
  const pages = [...new Set([1,page-1,page,page+1,max])].filter(x=>x>0&&x<=max).sort((a,b)=>a-b)
  const pager = max ? `<div class="paging"><span>第 ${start+1}–${Math.min(rows.length,start+listSize)} ${unit}，共 ${num(rows.length)} ${unit}</span>
    <div>${nav(page-1,'←')}${pages.map((x,i)=>(i&&x-pages[i-1]>1?'<span>…</span>':'')+nav(x,x)).join('')}${nav(page+1,'→')}</div></div>` : blank('没有匹配的记录，请调整筛选条件。')
  return [rows.slice(start,start+listSize),pager]
}
let db, questions, ids, runs, experiments, themes, taxonomy, groups, hard, path, params
let activeCase, detail
const positions = new Map()
async function json(u) {
  const res = await fetch(u)
  if(!res.ok) throw Error('本地数据无法读取')
  return res.json()
}
async function init() {
  db = await json('catalog.json')
  ;({questions,runs,taxonomy}=db)
  questions.sort((a,b)=>Number(a.id.slice(1))-Number(b.id.slice(1)))
  ids = byKey(questions,'id')
  themes = byKey(taxonomy.groups,'id')
  experiments = byKey(db.experiments,'experiment_id')
  groups = {}
  hard = questions.filter(isHard)
  for(const q of questions) if(q.group) (groups[q.group]??=[]).push(q)
}

function containsQuery(q, query, includeTitle=false) {
  const key=(query||'').trim().toLowerCase()
  if(!key)return true
  if(/^c\d+$/.test(key))return q.group?.toLowerCase()===key
  if(/^t\d+$/.test(key)&&ids[key.toUpperCase()])return q.id.toLowerCase()===key
  return [q.id,q.group,q.question,includeTitle?title(q):''].join(' ').toLowerCase().includes(key)
}
function experimentCondition(q) {
  if(q.experiment==='multi_hop')return '原始姓名'
  if(q.experiment==='long_short')return (q.form==='main'?'长问 · ':'短问 · ')+q.mechanism
  return q.mechanism||label(q.experiment)
}
function groupCondition(q) {
  return [q.experiment,q.condition,q.experiment==='long_short'?q.form:'',q.mechanism].join('|')
}
function tally(items,i) {
  const scores=items.map(q=>q.scores[i]).filter(Boolean)
  const valid=scores.filter(s=>s.decision==='已判')
  return {sent:scores.length,n:valid.length,correct:valid.filter(s=>s.answer_ok).length,strict:valid.filter(s=>s.strict).length}
}
