function casePage(q,tab) {
  const i=Number(params.model||0)
  const base=params.back?.startsWith('#/')?params.back:'#/bank'
  const from=base.startsWith('#/records')?'逐题记录':base.startsWith('#/compare')?'同组比较':base.startsWith('#/experiments')?'实验目录':'题库'
  const route=t=>caseUrl(q,t,i,base)
  const top=`<div class="spread top">${crumbs([[from,base],[isHard(q)?'困难题':label(q.experiment),url('bank',{type:q.experiment,range:isHard(q)?'hard':''})],[q.id]])}
    ${variants(q).length>1?go(base.startsWith('#/compare')?base:compareLink(q,route(tab),i),q.group?'同组对照':'关联题对照'):''}</div>
    <div class="question"><strong>${q.id}</strong><h1>${esc(q.question).replace(/^([^。]{14,38}。)([^。]{10,35}？)$/,'$1<br>$2')}</h1></div>
    <div class="rowtabs">${tabs([['阅读材料',route('read'),tab==='read'],['参考解答',route('ref'),tab==='ref'],['模型判分',route('score'),tab==='score']])}
      ${tab==='score'?modelSelect(i):tab==='read'?detail.materials.length+' 份材料':'证据链'}</div>`
  if(tab==='score')return top+judging(q,i,route)
  if(tab==='ref')return top+reference(q,route)
  const m=detail.materials.find(t=>t.id===params.mat)||detail.materials[0]
  const count=t=>[...t.text].length
  return top+`<div class="split reading"><aside>
    <div class="spread"><h3>材料目录</h3><small>字符数</small></div>
    ${detail.materials.map(t=>choice(t.id,num(count(t)),here({mat:t.id,offset:'',end:''}),t.id===m.id)).join('')}
    <p class="muted">本题共 ${num(detail.materials.reduce((n,t)=>n+count(t),0))} 字符</p>
    ${go(route('ref'),'查看参考解答')}</aside>
    <section><div class="toolbar"><strong>${m.id}</strong><small>第 ${detail.materials.indexOf(m)+1} 份材料</small>
    <form class="find"><input aria-label="材料内查找" placeholder="材料内查找" type="search" value="${esc(params.term)}"><span id="match"></span>
    <button type="button" id="prev" aria-label="上一处">←</button><button aria-label="下一处">→</button></form></div>
    <article class="passage" data-id="${m.id}" tabindex="0"></article><div class="track"><div></div></div>
    <div class="spread"><small>材料内位置</small><small id="position"></small></div></section></div>`
}
function bindReader(q) {
  const box=$('.passage')
  if(!box)return
  const t=detail.materials.find(t=>t.id===box.dataset.id).text
  const key=q.id+'/'+box.dataset.id
  const input=$('.find input')
  let current=-1, term, marks=[]
  const chars=[...t]
  function slide() {
    positions.set(key,box.scrollTop)
    $('.track div').style.width=Math.min(100,100*(box.scrollTop+box.clientHeight)/box.scrollHeight)+'%'
    $('#position').textContent=Math.round(100*(box.scrollTop+box.clientHeight)/box.scrollHeight)+'%　/　'+num(chars.length)+' 字符'
  }
  function focusAt(el) {
    if(el)box.scrollTop+=el.getBoundingClientRect().top-box.getBoundingClientRect().top-box.clientHeight*.27
  }
  function find(step) {
    if(input.value!==term){
      term=input.value
      box.innerHTML=term? t.split(term).map(esc).join('<mark>'+esc(term)+'</mark>'):esc(t)
      marks=[...box.querySelectorAll('mark')]
      current=step===1?-1:0
    }
    if(marks.length) {
      marks[current]?.classList.remove('now')
      current=(current+step+marks.length)%marks.length
      marks[current].classList.add('now')
      focusAt(marks[current])
    }
    $('#match').textContent=term?(marks.length?current+1+' / '+marks.length:'未找到'):''
  }
  $('.find').onsubmit=e=>{e.preventDefault();find(1)}
  $('#prev').onclick=()=>find(-1)
  input.oninput=()=>{if(!input.value){term=null;find(1)}}
  box.onscroll=slide
  if(params.offset!=null) {
    const a=+params.offset,b=+params.end
    box.innerHTML=esc(chars.slice(0,a).join(''))+'<mark class="now">'+esc(chars.slice(a,b).join(''))+'</mark>'+esc(chars.slice(b).join(''))
    focusAt(box.querySelector('mark'))
  }else{
    box.textContent=t
    box.scrollTop=positions.get(key)||0
  }
  slide()
}
function locate(mat,quote,span) {
  const t=detail.materials.find(m=>m.id===mat)?.text
  if(!t||!quote)return null
  let a,b
  if(span) [a,b]=span
  else{
    const pos=t.indexOf(quote)
    if(pos<0)return null
    a=[...t.slice(0,pos)].length;b=a+[...quote].length
  }
  return url('case/'+activeCase+'/read',{mat,offset:a,end:b,model:params.model,back:params.back})
}
function reference(q,route) {
  const ref=detail.reference
  return `<div class="split proof"><aside>
    <h2>${ref.answer_status==='insufficient'?'为什么无法确定？':'参考解答'}</h2>
    <span class="badge ${ref.answer_status==='answerable'?'':'warn'}">${statusText[ref.answer_status]}</span>
    ${ref.answer.length?`<p class="answer">${esc(ref.answer.join('、'))}</p>`:''}
    ${ref.core?`<p>${esc(Array.isArray(ref.core)?ref.core.join(' → '):ref.core)}</p>`:''}${go(route('score'),'查看模型判分','button')}</aside>
    <section><h2>推理依据</h2>
    <ol class="proofs">${ref.proof.map(p=>`<li><b>${esc(p.claim)}</b>
      ${(p.evidence||[]).map(e=>{
        const u=locate(e.material_id,e.quote)
        const txt=`<span class="id">${esc(e.material_id)} ${u?'↗':''}</span> ${esc(e.quote)}`
        return u?link(u,txt,'quote'):`<div class="quote">${txt}</div>`
      }).join('')}
      ${!p.evidence?.length?`<div class="material-refs">${p.material_ids.map(id=>link(url('case/'+q.id+'/read',{mat:id,back:params.back,model:params.model}),esc(id)+' ↗','id')).join('')}</div>`:''}</li>`).join('')}</ol></section></div>`
}
// Diff positions count Unicode characters just like the offsets in the score files.
function markedQuote(quote,match,source) {
  const chars=Array.from(source?match.text:quote)
  return match.diff.map(([op,a,b,c,d])=>{
    const text=chars.slice(source?c:a,source?d:b).join('')
    if(op==='equal')return esc(text)
    return text?`<mark>${esc(text)}</mark>`:'<span class="diff-gap" title="此处有缺字">▏</span>'
  }).join('')
}
function judging(q,i,route) {
  const score=detail.scores[i],resp=detail.responses[i]
  if(!score)return blank('该模型未评测这道题。可切换模型版本查看。')
  if(score.decision!=='已判')return blank(esc(score.decision)+'，未计入评分分母。')
  const answer=resp.parsed, proof=detail.reference.proof.flatMap(step=>step.evidence||[])
  const evidence=answer.evidence||[]
  const detailKey=params.metric||(!score.support_ok?'support_ok':!score.located?'located':'answer_ok')
  const records=params.back?.startsWith('#/records')&&Number(new URLSearchParams(params.back.split('?')[1]).get('model'))===i?params.back:url('records',{model:i,type:q.experiment,query:q.id})
  const quotes=evidence.map((e,j)=>{
    const cite=score.citations[j],matched=cite?.spans?.[0]
    const id=e?.material_id||cite?.material_id
    const text=e?.quote||String(e)
    const suggestion=detail.suggestions[i][j]
    const near=suggestion&&locate(id,text,suggestion.span)
    const target=matched?locate(id,text,matched):null
    const ref=proof.find(x=>x.material_id===id && x.quote.startsWith(text) && x.quote.length>text.length)
    const suffix=ref?.quote.slice(text.length)
    const omitted=detailKey==='support_ok'&&!score.support_ok&&suffix&&!evidence.some(a=>a?.quote?.includes(suffix))
    return {omitted,missing:!target,html:`<div class="citation">
      <div class="spread"><b>${esc(id)} · 第 ${j+1} 条引文</b>${target?go(target,'定位材料'):'<span class="bad">未定位</span>'}</div>
      <blockquote class="${target?'':'warn'}"><b>${target?'已引用':'模型引文'}</b><span>${near?markedQuote(text,suggestion,false):esc(text)}</span></blockquote>
      ${near?`<blockquote class="near"><b>候选原文</b><span>${markedQuote(text,suggestion,true)}</span></blockquote>
        <div class="spread near-actions"><small>相似片段仅供复核，原判分不变。</small>${go(near,'查看原文位置')}</div>`:''}
      ${omitted?`<blockquote class="warn"><b>参考续文</b><span>${esc(suffix)}</span></blockquote>`:''}
    </div>`}
  })
  if(detailKey==='support_ok')quotes.sort((a,b)=>Number(!!b.omitted)-Number(!!a.omitted))
  if(detailKey==='located')quotes.sort((a,b)=>Number(b.missing)-Number(a.missing))
  return `<div class="split proof score"><aside><div class="model-title"><h2>${runs[i]}</h2>
    <span class="badge ${score.strict?'':'warn'}">${score.strict?'严格通过':'未严格通过'}</span></div>
    <h3>模型回答</h3><p class="answer">${esc(answer.answer?.join('、')||statusText[answer.status])}</p>
    <p class="brief">${esc(answer.brief)}</p>
    <div class="metrics">${Object.entries(fields).map(([k,v])=>link(here({metric:k}),v+tick(score[k]),'spread '+(detailKey===k?'picked':''))).join('')}</div>
    <details><summary>查看原始回答</summary><pre>${esc(resp.raw_final)}</pre></details>
    ${go(records,'查看对应的评测记录')}</aside>
    <section><h2>${score.strict?'四项判分均通过':score.answer_ok?'答对了，为什么没通过？':'判分依据'}</h2>
    <p>${esc(score.reason)}</p>
    ${['answer_ok','status_ok'].includes(detailKey)?`<div class="verdict"><b>${fields[detailKey]}</b>
      <p>参考　${esc(detailKey==='answer_ok'?q.answer.join('、')||statusText[q.status]:statusText[q.status])}</p>
      <p>模型　${esc(detailKey==='answer_ok'?answer.answer?.join('、')||statusText[answer.status]:statusText[answer.status])}</p></div>`:''}
    ${quotes.map(x=>x.html).join('')||blank('模型没有提交引文。')}
    ${go(route('ref'),'回看参考解答')}</section></div>`
}
