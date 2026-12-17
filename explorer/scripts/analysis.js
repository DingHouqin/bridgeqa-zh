// Pair direction comes only from the published pair list. Unpaired inputs still contribute
// to their own condition's rates, never to the transition table.
function experimentAnalysis(exp,i) {
  const id=exp?.experiment_id
  const endpoint=id==='long_short'||(!id&&params.scope==='endpoint')
  const scope=endpoint?'endpoint':'whole'
  const pairs=db.pairs.filter(p=>p.scope===scope&&(!id||ids[p.right_case_id].experiment===id))
  const modelLink=url('models',{model:i,by:id?'condition':'type',type:id})
  const inputs=id?questions.filter(q=>q.experiment===id):[]
  const baselines=id?[...new Set(pairs.map(p=>ids[p.left_case_id]).filter(q=>q.experiment!==id))]:[]
  const rows=[...baselines,...inputs]
  const breakdown=id?`<div class="spread sectionline"><h3>各条件成绩</h3>${go(modelLink,'查看模型分项')}</div>
    <div class="tablewrap"><table class="matrix"><thead><tr><th>实验条件</th><th>送测 / 已判</th><th>内容准确率</th><th>严格通过率</th></tr></thead>
    <tbody>${conditions(rows).map(([key,items])=>`<tr><td>${conditionLabel(items[0],rows)}</td>
      ${rates(items,i,{type:items[0].experiment,condition:key},true)}</tr>`).join('')}</tbody></table></div>
    <p class="note">各条件按自身已判题数计分。${baselines.length?'原始姓名取配对涉及的基础题，每道只算一次。':''}${endpoint?'这里是整题成绩，下方单独比较共同终点。':''}</p>`:''
  const switches=id?'':tabs([['整题配对',pairView({scope:'whole'}),!endpoint],['长短问共同终点',pairView({scope:'endpoint'}),endpoint]])
  const head=`<div class="spread analysis-model">${modelSelect(i)}${switches}</div>${breakdown}`
  if(!pairs.length)return head+`<p class="empty">该实验没有登记独立配对，仅展示各条件成绩。${id==='multi_hop'?go(url('experiments',{exp:'renaming',model:i,view:'analysis'}),'查看与改名题的配对'):''}</p>`
  const strict=!endpoint && params.metric==='strict'
  const reading=endpoint?'共同终点内容':strict?'严格通过':'内容正确'
  const pass=strict?'通过':'正确', fail=strict?'未通过':'错误'
  const transitions={'11':pass+' → '+pass,'10':pass+' → '+fail,'01':fail+' → '+pass,'00':fail+' → '+fail}
  const patterns=['11','10','01','00']
  function value(q,other) {
    const s=q.scores[i]
    if(s?.decision!=='已判')return null
    if(endpoint)return s.endpoint?.other_case_id===other.id?s.endpoint.answer_ok:null
    return strict?s.strict:s.answer_ok
  }
  const comparisons=pairs.map(p=>{
    const left=ids[p.left_case_id],right=ids[p.right_case_id]
    const a=value(left,right),b=value(right,left)
    const flow=typeof a==='boolean'&&typeof b==='boolean'?String(+a)+String(+b):null
    const name=id?p.comparison:label(right.experiment)+' · '+p.comparison
    return {left,right,name,flow}
  })
  const valid=comparisons.filter(p=>p.flow)
  const names=[...new Set(comparisons.map(p=>p.name))]
  const pairedTable=`<div class="spread sectionline"><h3>${endpoint?'长短问共同终点':'整题配对变化'}</h3>
    ${endpoint?'<small>仅比较终点内容</small>':tabs([['内容正确',pairView({metric:'content'}),!strict],['严格通过',pairView({metric:'strict'}),strict]])}</div>
    <p class="pair-info">登记 <b>${pairs.length}</b> 对　有效 <b>${valid.length}</b> 对　未纳入 <b>${pairs.length-valid.length}</b> 对</p>
    <p class="note">按登记方向比较同一模型的两份答卷。${endpoint?'只统计两端均已判且有共同终点内容判分的配对，不计算终点严格通过率。':'只统计两端均已判的配对。点击数量可查看题组。'}</p>
    <div class="tablewrap"><table class="matrix transition">
      <thead><tr><th>对照条件</th><th>有效 / 登记</th>${patterns.map(k=>`<th>${transitions[k]}</th>`).join('')}</tr></thead>
      <tbody>${names.map(name=>{
        const pool=comparisons.filter(p=>p.name===name)
        const n=pool.filter(p=>p.flow).length
        return `<tr><td>${esc(name)}</td><td>${n} / ${pool.length}</td>${patterns.map(flow=>{
          const count=pool.filter(p=>p.flow===flow).length
          const selected=params.comparison===name&&params.flow===flow
          return `<td>${count?link(filterUrl({comparison:name,flow}),count,'pair-num '+(selected?'selected':'')):(n?'0':'—')}</td>`
        }).join('')}</tr>`
      }).join('')}</tbody></table></div>`
  if(!valid.length)return head+pairedTable+blank('本模型没有可用于本项比较的成对判分。')
  if(!params.flow)return head+pairedTable
  const filtered=valid.filter(t=>t.flow===params.flow&&t.name===params.comparison)
  filtered.sort((a,b)=>a.right.group.localeCompare(b.right.group))
  const [page,pager]=paginate(filtered,'对')
  return head+pairedTable+`<section id="pair-list"><div class="spread sectionline"><h3>${esc(params.comparison)}</h3>${link(pairView({}),'收起','jump')}</div>
    <p class="note">${reading} · ${esc(transitions[params.flow])}　共 ${filtered.length} 对</p>
    ${page.map(({left,right})=>link(url('compare/'+right.group,{exp:right.experiment,model:i,left:left.id,right:right.id,back:location.hash}),
      `<span class="id">${right.group}</span><span class="snippet">${esc(title(right))}</span><span>${left.id} → ${right.id}</span><span>→</span>`,'pair-row result')).join('')}${pager}</section>`
}
function pairView(changes){
  return filterUrl({flow:null,comparison:null,...changes})
}
