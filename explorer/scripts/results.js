const subsets = {
  all:['全部已判',s=>s.decision==='已判'],
  strict:['严格通过',s=>s.strict],
  correct:['内容正确',s=>s.answer_ok],
  gap:['答对但未严格通过',s=>s.answer_ok&&!s.strict],
  wrong:['内容错误',s=>s.decision==='已判'&&!s.answer_ok],
  missing:['未判',s=>s.decision!=='已判']
}
const dimensions={type:'具体题型',area:'研究方向',task:'能力标签',direction:'内容主题',status:'可答状态'}
function scopeRows(opts) {
  return (opts.range==='hard'?hard:questions).filter(q=>
    (!opts.area||q.area===opts.area)&&(!opts.type||q.experiment===opts.type)
    &&(!opts.task||q.tasks.includes(opts.task))&&(!opts.direction||q.direction===opts.direction)
    &&(!opts.status||q.status===opts.status)&&(!opts.condition||groupCondition(q)===opts.condition))
}
function scopeTitle(s) {
  return [s.range==='hard'?'困难题':'',taxonomy.areas[s.area],s.type&&label(s.type),
    taxonomy.tasks[s.task],taxonomy.directions[s.direction],statusText[s.status],s.condition&&experimentCondition(scopeRows(s)[0])]
    .filter(Boolean).join(' · ')||'全部题目'
}
function rates(items,i,scope,showCoverage=false) {
  const r=tally(items,i)
  const target=show=>url('records',{...scope,model:i,show,back:location.hash})
  const f=(n,show)=>r.n?link(target(show),`<strong>${num(n)}</strong> <small>/ ${num(r.n)}</small>`,'fraction'):`<small>${r.sent?'未判':'未测'}</small>`
  const size=r.sent?link(target(r.n?'all':'missing'),`${num(r.sent)} / ${num(r.n)}`):'<small>未测</small>'
  return `${showCoverage?`<td>${size}</td>`:''}<td>${f(r.correct,'correct')}</td><td>${f(r.strict,'strict')}</td>`
}
function conditions(items) {
  const buckets=new Map()
  for(const q of items){
    const key=groupCondition(q)
    if(!buckets.has(key))buckets.set(key,[])
    buckets.get(key).push(q)
  }
  const priority=['base','as_recorded','one_change','baseline','original','direct']
  const rank=q=>priority.includes(q.condition)?priority.indexOf(q.condition):priority.length
  return [...buckets].sort(([,a],[,b])=>rank(a[0])-rank(b[0])||b.length-a.length)
}
function conditionLabel(q,items) {
  const s=experimentCondition(q)
  const duplicate=items.some(x=>experimentCondition(x)===s&&groupCondition(q)!==groupCondition(x))
  return esc(s)+(duplicate?`<small class="subcode">${esc(q.condition||q.form)}</small>`:'')
}
function models() {
  const {model='',range='',by='type',area='',type=''}=params
  const selected=model===''?runs.map((_,i)=>i):[Number(model)]
  const full=range==='hard'?hard:questions
  const areaRows=full.filter(q=>!area||q.area===area)
  const selection={range,area,type}
  const data=scopeRows(selection)
  const fieldsFor = {area:taxonomy.areas,task:taxonomy.tasks,direction:taxonomy.directions,status:statusText,
    type:Object.fromEntries(Object.keys(experiments).map(id=>[id,label(id)]))}
  const options=(obj,contains,first)=>[['',first],...Object.entries(obj).filter(([key])=>contains(key))]
  const areaList=options(fieldsFor.area,k=>full.some(q=>q.area===k),'全部研究方向')
  const typeList=options(fieldsFor.type,k=>areaRows.some(q=>q.experiment===k),'全部题型')
  const axes=Object.entries(dimensions).filter(([k])=>!(k==='type'&&type))
  if(type)axes.unshift(['condition','实验条件'])
  const axis=axes.some(([k])=>k===by)?by:axes[0][0]
  const single=selected.length===1
  const list=axis==='condition'
    ?conditions(data).map(([key,rows])=>({key,rows,name:conditionLabel(rows[0],data)}))
    :Object.entries(fieldsFor[axis]).map(([key,s])=>({key,name:esc(s),rows:scopeRows({...selection,[axis]:key}).filter(q=>!area||q.area===area)})).filter(x=>x.rows.length)
  // Keep the taxonomy order within each part and put a model's measured rows first.
  if(single) {
    const covered=new Set(list.filter(x=>x.rows.some(q=>q.scores[selected[0]])))
    list.sort((a,b)=>Number(covered.has(b))-Number(covered.has(a)))
  }
  const header=single?'<th>送测 / 已判</th><th>内容准确率</th><th>严格通过率</th>':
    selected.map(i=>`<th colspan="2">${link(here({model:i}),runs[i])}</th>`).join('')
  const lines=list.map(({key,rows,name})=>{
    const filter={...selection,[axis]:key}
    const loc=axis==='type'?here({type:key,by:'condition'}):axis==='area'?here({area:key,by:'type',type:''}):null
    return `<tr><td>${loc?link(loc,name+' <span class="arr">↗</span>'):name}</td>
      ${selected.map(i=>rates(rows,i,filter,single)).join('')}</tr>`
  }).join('')
  return banner('模型评测','总表展示各模型的完整评测范围。选择模型和题型查看分项成绩，点击分数核对答卷。','models')+`
    <div class="tablewrap"><table class="overall" aria-label="各模型完整评测范围"><thead><tr><th>模型版本</th><th>评测范围</th><th>送测 / 已判</th><th>内容准确率</th><th>严格通过率</th></tr></thead><tbody>
    ${runs.map((name,i)=>`<tr class="${String(i)===model?'chosen':''}"><td>${link(here({model:i}),name)}</td><td>${['全库','六个方向分层抽样','困难题'][i]}</td>
      ${rates(questions,i,{},true)}</tr>`).join('')}
    </tbody></table></div>
    <div class="spread subhead"><h2>分项表现</h2>${go('#/method/rules','评分规则')}</div>
    <div class="controls">
      ${[['model','模型',[['','全部模型'],...runs.map((s,i)=>[i,s])],model],
         ['range','题目范围',[['','全部题目'],['hard','困难题 285']],range],
         ['area','研究方向',areaList,area],['type','题型',typeList,type],['by','分组方式',axes,axis]]
        .map(([k,s,choices,v])=>`<div><small>${s}</small>${select(k,choices,v,s)}</div>`).join('')}
      ${link('#/models','重置','jump')}
    </div>
    <div class="spread contextline"><p>${single?`<strong>${runs[selected[0]]}</strong>　${num(tally(data,selected[0]).sent)} 题送测，${num(tally(data,selected[0]).n)} 题已判。`:
      '各模型按各自已判题数计算，分母不同。'}${axis==='task'?'同一题可能有多个能力标签，各行题数不可相加。':''}</p>
      ${type?go(url('experiments',{exp:type,view:'analysis',model}),'对照分析'):''}</div>
    <div class="tablewrap"><table class="matrix"><thead><tr><th ${single?'':'rowspan="2"'}>${axis==='condition'?'实验条件':dimensions[axis]}</th>${header}</tr>
      ${single?'':`<tr>${selected.map(()=>'<th>内容准确率</th><th>严格通过率</th>').join('')}</tr>`}</thead>
    <tbody>${lines}</tbody></table></div>
    <p class="note">分母仅含已判题。未测表示没有这批答卷，未判表示已送测但没有可计分的回答。点击模型名查看其分项成绩，点击送测 / 已判列查看答卷。</p>`
}
function records(){
  const {query='',show='all'}=params
  const i=Number(params.model||0)
  const all=scopeRows(params).filter(q=>q.scores[i])
  const searched=all.filter(q=>containsQuery(q,query,true))
  const take=k=>searched.filter(t=>subsets[k][1](t.scores[i]))
  const matching=take(show)
  const [page,pager]=paginate(matching)
  const keys=Object.keys(subsets).filter(k=>k!=='missing'||take(k).length||show===k)
  const back=params.back?.startsWith('#/')?params.back:'#/models'
  const source=back.startsWith('#/experiments')?'返回实验分析':'返回评测'
  const total=tally(all,i)
  return `<div class="spread top">${crumbs([['模型评测','#/models'],[runs[i],url('models',{model:i})],[scopeTitle(params)]])}
    ${go(back,source)}</div>
    <div class="count"><h1>${subsets[show][0]}</h1><span class="badge">当前匹配 ${num(matching.length)} 题</span></div>
    <p class="contextline">筛选前 · ${runs[i]} · ${esc(scopeTitle(params))}　送测 ${num(total.sent)} 题，已判 ${num(total.n)} 题，内容正确 ${num(total.correct)} 题，严格通过 ${num(total.strict)} 题。</p>
    <div class="toolbar filters">${tabs(keys.map(k=>[subsets[k][0]+'  '+take(k).length,filterUrl({show:k}),show===k]))}
    ${search('搜索题号、对照组号、组名或题干')}</div>
    <div class="tablewrap"><table class="records"><thead><tr><th>题号 / 组号</th><th>组名</th>
    ${Object.values(fields).map(s=>'<th>'+s+'</th>').join('')}<th>判分归类</th><th></th></tr></thead>
    <tbody>${page.map(t=>{
      const s=t.scores[i],u=caseUrl(t,'score',i)
      return `<tr data-jump="${esc(u)}"><td>${link(u,t.id,'id')}<small>${t.group||''}</small></td><td>${esc(title(t))}</td>
        ${Object.keys(fields).map(k=>`<td>${s.decision==='已判'?tick(s[k]):'—'}</td>`).join('')}
        <td>${esc(s.category||s.decision)}</td><td>→</td></tr>`
    }).join('')}</tbody></table></div>${pager}`
}
function method(key='rules'){
  const sections={intro:'题库构成',design:'对照设计',protocol:'作答协议',rules:'评分规则',download:'数据下载'}
  const explain=(head,body)=>`<h2>${head}</h2><p>${body}</p>`
  const docs={
    intro:explain('题库构成','152 道母题衍生出 1,516 份独立输入。每份输入包含题干、按序排列的材料和统一作答要求。')
      +Object.entries(taxonomy.areas).map(([k,s])=>choice(k+'　'+s,questions.filter(t=>t.area===k).length+' 题',url('bank',{area:k}))).join(''),
    design:explain('对照设计','19 项实验分别改变材料或问法。配对记录包含 599 对整题比较、36 对长短问共同终点比较，配对不增加题数。')
      +explain('困难题','夹页是穿插在正文中的补充记录。95 组三题分别独立作答。每组前两题共用题干，只改一条关键记录。第三题调整提问目标、引入缺证、多义或冲突，也可能仅删除无关旁记。')
      +hardTypes.map(k=>choice(label(k),labelCount(k)+' 题',url('experiments',{exp:k}))).join(''),
    protocol:explain('作答协议',esc(db.protocol.instruction))+`<p>${esc(db.protocol.answer_policy)}</p><p>${esc(db.protocol.output_contract.quote_policy)}</p>
      <details><summary>查看输出要求</summary><pre>${esc(JSON.stringify(db.protocol.output_contract,null,2))}</pre></details>`,
    rules:explain('评分规则','内容准确率只看结论是否正确。严格通过率要求以下四项全部通过。两项指标均以已判题数为分母。')
      +Object.values(fields).map((s,i)=>`<div class="rule"><em>0${i+1}</em><b>${s}</b><span>${['给出的答案是否符合参考结论。','能否区分可作答、证据不足、存在多解和记录冲突。','所引材料是否支持得出结论所需的每一步。','引文能否在所标注的那份材料中找到。'][i]}</span></div>`).join('')
  }
  function labelCount(id){return hard.filter(q=>q.experiment===id).length}
  return banner('方法与数据','了解题目如何构造、模型如何作答，以及每一项分数如何计算。','method')+`
    <div class="split methods"><aside><h3>本页目录</h3>${Object.entries(sections).map(([k,s])=>choice(s,'','#/method/'+k,k===key)).join('')}</aside>
      <section>${key==='download'?'':docs[key]}<div class="downloads ${key==='download'?'only':''}">
      <div class="spread"><h2>数据下载</h2><small>按使用目的选择材料</small></div>
      <div class="packages">${[['questions','题面与材料','题干、材料与作答规则'],['design','参考与实验设计','参考答案、证据与对照关系'],['runs','模型评测记录','运行设置、最终回答与判分']].map(([file,s,desc])=>`<a download href="download/BridgeQA-ZH-${file}.zip"><div class="spread">${s}<span>↓</span></div><small>${desc}</small></a>`).join('')}</div>
      ${key==='download'?'<p class="note">三份 ZIP 分别保留项目内原文件和目录结构。独立作答只需下载「题面与材料」。</p>':''}</div></section>
    </div>`
}
