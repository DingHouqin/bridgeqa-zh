function home() {
  return `<div class="hero"><h1>BridgeQA-ZH</h1><p>基于《红楼梦》的中文多跳推理评测基准</p>
    <div class="actions">${go('#/bank','浏览题库','button')}${link('#/method/download','下载数据集 <span>↓</span>','download')}</div></div>`
}
const filterUrl = changes => here({page:null,...changes})
const caseUrl = (q,tab='read',model,back=location.hash) => url('case/'+q.id+'/'+tab,{model,back})
function bank() {
  const {range,type,area,task,query='',order} = params
  const inHard = range==='hard'
  const pool = questions.filter(q=>containsQuery(q,query))
  const data = inHard?pool.filter(isHard):pool
  // Facet counts include the query and every other active facet.
  const matchesFacet = (q,except) => (!type||except==='type'||q.experiment===type)
    &&(!area||except==='area'||q.area===area)&&(!task||except==='task'||q.tasks.includes(task))
  const matches = data.filter(q=>matchesFacet(q))
  if(order==='desc')matches.reverse()
  const [rows,pager]=paginate(matches)
  function filters(name,key,entries,accept,open=false){
    const allowed=data.filter(q=>matchesFacet(q,key))
    return `<details ${open||params[key]?'open':''}><summary>${name}</summary>${
      entries.map(([id,s])=>{
        const n=allowed.filter(q=>accept(q,id)).length
        if(!n&&params[key]!==id)return `<div class="choice disabled"><span>${esc(s)}</span><span>0</span></div>`
        return choice(s,num(n),filterUrl({[key]:params[key]===id?'':id}),params[key]===id)
      }).join('')}</details>`
  }
  return banner('题库','全库收录 152 道母题，共 1,516 份独立输入。','bank')+`
    <div class="split"><aside><h3>题目范围</h3>
      ${choice('全部题目',num(pool.filter(q=>matchesFacet(q)).length),filterUrl({range:''}),!inHard)}
      ${choice('困难题',num(pool.filter(q=>isHard(q)&&matchesFacet(q)).length),filterUrl({range:'hard'}),inHard)}
      ${filters('题型','type',Object.keys(experiments).filter(k=>!inHard||hardTypes.includes(k)||k===type).map(k=>[k,label(k)]),(q,id)=>q.experiment===id,inHard)}
      ${filters('研究方向','area',Object.entries(taxonomy.areas),(q,id)=>q.area===id)}
      ${filters('能力标签','task',Object.entries(taxonomy.tasks),(q,id)=>q.tasks.includes(id))}
    </aside><section>
      <div class="toolbar">${search('搜索题号、对照组号或题干关键词')}<span>${num(matches.length)} 题</span>${select('order',[['asc','题号升序'],['desc','题号降序']],order,'排序')}</div>
      ${query||type||area||task?`<div class="spread chips"><small>${[type&&label(type),taxonomy.areas[area],taxonomy.tasks[task],query&&'“'+query+'”'].filter(Boolean).map(esc).join('　·　')}</small>${link(url('bank',{range}),'清除筛选')}</div>`:''}
      <div class="line head"><span>题号 / 组号</span><span>题干</span><span>题型</span></div>
      ${rows.map(q=>link(caseUrl(q),`<span class="id">${q.id}<small>${q.group||''}</small></span><span class="snippet">${esc(q.question)}</span><small>${esc(label(q.experiment))}</small><span>→</span>`,'line result')).join('')}
      ${pager}
    </section></div>`
}
function variants(q) {
  if(q.group) return groups[q.group]
  return [ids[q.parent],q].filter(Boolean)
}
function compareLink(q,back=location.hash,model=params.model) {
  return url('compare/'+(q.group||q.id),{back,model,exp:q.experiment})
}
function expIndex() {
  const i=Number(params.model||0)
  const overall=params.exp==='all'
  const analysing=overall||params.view==='analysis'
  const exp = experiments[params.exp] || experiments.narrative_link
  const id = exp.experiment_id, all=questions.filter(q=>q.experiment===id)
  const keys = [...new Set(all.map(q=>q.group||q.id))].sort()
  const [page,pager] = paginate(keys,'组')
  const indexLink=exp=>url('experiments',{exp,view:analysing?'analysis':'',model:i})
  const sidebar = Object.entries(taxonomy.areas).map(([k,s])=>`<details ${!overall&&exp.area_id===k?'open':''}>
    <summary><b>${k}</b>${esc(s)}</summary>
    ${db.experiments.filter(e=>e.area_id===k).map(e=>choice(e.label,questions.filter(q=>q.experiment===e.experiment_id).length,
      indexLink(e.experiment_id),!overall&&e.experiment_id===id)).join('')}</details>`).join('')
  const intro = hardTypes.includes(id)?'每组三题。第二题改写一条关键记录，第三题另设条件。':
    id==='evidence'?'按题号查看当前输入与关联题，关联题不重复计数。':
    id==='long_short'?'长问和短问只比较共同终点。':'同组还可查看关联的其他实验条件。'
  const directory=`<p class="muted">${intro}</p>
    <div class="line head"><span>${id==='evidence'?'题号':'组号'}</span><span>组名</span><span>${hardTypes.includes(id)?'第三题的条件':'实验条件'}</span></div>
    ${page.map(key=>{
      const g=groups[key]||[ids[key]],q=g.find(t=>t.experiment===id)
      const third=g.find(t=>!['as_recorded','one_change'].includes(t.condition))
      return link(g.length===1&&q.group?caseUrl(q,'read',i):compareLink(q,location.hash,i),`<span class="id">${key}</span><span class="snippet">${esc(title(q))}</span>
        <small>${esc(hardTypes.includes(id)?third.mechanism:g.length===1?q.mechanism:g.length+' 份输入')}</small><span>→</span>`,'line result')
    }).join('')}${pager}`
  return banner('对照实验','按研究方向浏览 19 项实验，查看同一组题目改动了哪些条件。','exp')+`
    <div class="split exp"><aside><h3>研究方向</h3>${choice('全部配对分析','↗',indexLink('all'),overall)}${sidebar}</aside>
    <section>${overall?`<h2>全部配对分析</h2>${experimentAnalysis(null,i)}`:`
      <div class="spread"><h2>${exp.label}</h2><span class="good">${keys.length} ${id==='evidence'?'条':'组'}　/　${all.length} 题</span></div>
      <p class="purpose">${esc(exp.purpose)}。</p>
      <div class="rowtabs">${tabs([['对照组浏览',url('experiments',{exp:id,model:i}),!analysing],['实验分析',url('experiments',{exp:id,model:i,view:'analysis'}),analysing]])}</div>
      ${analysing?experimentAnalysis(exp,i):directory}`}</section></div>`
}
function difference(a,b) {
  if(a===b||!a)return esc(b)
  let start=0,end=0
  while(start<Math.min(a.length,b.length)&&a[start]===b[start])start++
  while(end<Math.min(a.length,b.length)-start&&a[a.length-1-end]===b[b.length-1-end])end++
  return esc(b.slice(0,start))+'<mark>'+esc(b.slice(start,b.length-end))+'</mark>'+esc(b.slice(b.length-end))
}
function comparison(key) {
  const order={base:0,original:0,as_recorded:0,one_change:1}
  const group=groups[key]||variants(ids[key])
  const pair=params.left&&db.pairs.find(p=>p.left_case_id===params.left&&p.right_case_id===params.right&&ids[p.right_case_id].group===key)
  const rows=pair?[ids[pair.left_case_id],ids[pair.right_case_id]]:[...group].sort((a,b)=>(order[a.condition]??2)-(order[b.condition]??2))
  const q=rows[0],i=Number(params.model||0)
  const experiment=group.find(t=>t.experiment===params.exp)?.experiment||group.find(t=>t.experiment==='renaming')?.experiment||ids[key]?.experiment||q.experiment
  const back=params.back?.startsWith('#/')?params.back:url('experiments',{exp:experiment,model:i})
  const base=ids[q.base]
  const same=rows.every(t=>t.question===q.question)
  const full=params.full==='1'
  const baseChange=rows.find(t=>t.changes.length)?.changes
  const isBase=t=>t===q&&q.condition==='as_recorded'
  const compact = s=>s?.replace(/^〔夹页[^〕]*〕/,'')||''
  const blurb=txt=>{
    if(typeof txt!=='string')return txt
    const sentence=txt.match(/^.+?[。！？]/)?.[0]
    return sentence&&txt.length>55?sentence:txt
  }
  const condition=t=>t.experiment==='long_short'?(t.form==='main'?'长问 · ':'短问 · ')+t.mechanism:({as_recorded:'原记录',one_change:'改动一处',base:'基础题',unresolved:'缺少证据',other_query:'更换查询目标'}[t.condition]||t.mechanism||label(t.experiment))
  const cell=t=>{
    let edits=t.changes
    if(isBase(t)&&baseChange&&!edits.length) edits=baseChange.map(c=>({...c,after:c.before,before:c.after}))
    const change=edits.map(c=>`<p class="edit"><small>${esc(c.material_id)}</small>
      ${full&&!isBase(t)?`<del>${esc(c.before)}</del>`:''}${difference(full?c.before:compact(c.before),full?c.after:compact(c.after))||'（删除此处记录）'}</p>`).join('')
    return `<section>
      <div class="condition">${link(caseUrl(t,'read',i),t.id+' ↗','id')} <small>${esc(condition(t))}</small></div>
      ${!same?`<p>${full?esc(t.question):difference(q.question,t.question)}</p>`:''}
      ${change||`<p>${esc(t.location||'题干与正文')} · ${esc(t.mechanism||'基础条件')}</p>`}
      ${full?go(caseUrl(t,'read',i),'阅读完整题面'):''}</section>`
  }
  const grid=fn=>`<div class="grid" style="--count:${rows.length}">${rows.map(fn).join('')}</div>`
  return `<div class="spread top">${crumbs([['对照实验','#/experiments'],[label(experiment),url('experiments',{exp:experiment,model:i})],[key]])}${go(back,'返回上一页')}</div>
    <div class="spread compare-title"><h1>${esc(title(q))}</h1><span>${same?'同一题干':'关联题干'}，${rows.length} 份输入</span></div>
    <div class="group-origin">母题 ${link(caseUrl(base,'read',i),base.id+' ↗','id')}<span>${label(experiment)} · ${pair?'按登记方向比较两题':'组内条件对照'}</span>
      ${pair?link(here({left:null,right:null}),'查看整组','jump'):''}
      ${go(url('experiments',{exp:experiment,view:'analysis',model:i}),'实验分析')}</div>
    ${same?`<p class="common">${esc(q.question)}</p>`:''}
    <div class="spread compare-bar"><b>条件对照</b>${link(here({full:full?'':'1'}),'<i></i>只看改动','switch '+(full?'':'on'))}</div>
    ${pair?.scope==='endpoint'?`<p class="pair-info">共同终点内容判分　${rows.map(t=>{
      const value=t.scores[i]?.endpoint?.answer_ok
      return t.id+' '+(value==null?'无终点判分':value?'正确':'错误')
    }).join(' → ')}。下方保留整题判分。</p>`:''}
    <div class="compare-scroll">${grid(cell)}
    ${grid(t=>`<section><small>参考结论</small><h2>${esc(t.answer.join('、')||statusText[t.status])}</h2><p>${esc(full?t.core:blurb(t.core))}</p></section>`)}
    <div class="spread modelbar">${modelSelect(i)}<small>模型回答　/　内容判分</small></div>
    ${grid(t=>{
      const s=t.scores[i]
      if(s?.decision!=='已判')return `<section>${s?esc(s.decision):'未测'}</section>`
      return `<section><p class="reply">${esc(s.status==='insufficient'?'无法确定':s.answer.join('、')||statusText[s.status])}</p>
        ${tick(s.answer_ok,s.answer_ok?'内容正确':'内容错误')}　<small>${s.strict?'严格通过':'未严格通过'}</small>
        <div>${go(caseUrl(t,'score',i),'查看判分与引文')}</div></section>`
    })}</div>`
}
