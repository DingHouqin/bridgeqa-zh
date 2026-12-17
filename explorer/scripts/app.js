const ready=init()
async function render() {
  const route=location.hash||'#/'
  const [page,query]=route.slice(2).split('?')
  const [section,key,tab='read']=page.split('/')
  path=page
  params=Object.fromEntries(new URLSearchParams(query))
  const active={case:'bank',compare:'experiments',records:'models'}[section]||section
  document.body.classList.toggle('landing',!section)
  for(const a of document.querySelectorAll('nav a')) {
    if(a.getAttribute('href')==='#/'+active)a.setAttribute('aria-current','page')
    else a.removeAttribute('aria-current')
  }
  if(!section){
    main.innerHTML=home()
    document.title='BridgeQA-ZH · 中文多跳推理评测基准'
    return
  }
  try {
    await ready
    if(route!==location.hash)return
    let body
    if(section==='case' && ids[key]){
      if(activeCase!==key){
        const data=await json('case/'+key+'.json')
        if(location.hash!==route)return
        activeCase=key
        detail=data
      }
      body=casePage(ids[key],tab)
    }else{
      const pages={bank,experiments:expIndex,models,records,method,compare:comparison}
      body=Object.hasOwn(pages,section)?pages[section](key):blank('页面不存在')
    }
    main.innerHTML=body
    document.title=($('main h1')?.textContent||'')+' · BridgeQA-ZH'
    if(section==='case')bindReader(ids[key])
    for(const s of document.querySelectorAll('select[data-select]')){
      s.onchange=()=>{
        const field=s.dataset.select
        const changes={[field]:s.value,page:''}
        if(section==='models'){
          if(field==='range')Object.assign(changes,{area:'',type:'',by:'type'})
          if(field==='area')Object.assign(changes,{type:'',by:'type'})
          if(field==='type')changes.by=s.value?'condition':'type'
        }
        if(section==='experiments')Object.assign(changes,{comparison:'',flow:''})
        if(section==='case')changes.metric=''
        location.hash=here(changes)
      }
    }
    for(const tr of document.querySelectorAll('[data-jump]'))tr.onclick=()=>location.hash=tr.dataset.jump
    const form=$('form.search')
    if(form){
      const submit=()=>{location.hash=filterUrl({query:form.elements.query.value.trim()})}
      form.onsubmit=e=>{e.preventDefault();submit()}
      form.elements.query.oninput=e=>{if(!e.target.value&&params.query)submit()}
    }
    if($('#pair-list'))$('#pair-list').scrollIntoView({block:'nearest'})
    else window.scrollTo(0,0)
  }catch(err){
    console.error(err)
    main.innerHTML=blank('本页没有可显示的内容。请检查地址或本地数据。')+go('#/','返回首页')
  }
}
window.addEventListener('hashchange',render)
render()
