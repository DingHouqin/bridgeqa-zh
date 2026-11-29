import {renderHome} from './home.js';
import {renderLibrary} from './library.js';
import {renderDetail} from './detail.js';
import {renderModels, renderRun, renderResult} from './models.js';
import {renderGroup} from './groups.js';
import {renderCompare} from './compare.js';
import {renderMethods} from './methods.js';
import {renderDocument} from './documents.js';
import {esc, textValue, downloadJson} from './shared.js';

const page = document.getElementById('bq-page');
const siteRoot = new URL('./', import.meta.url);
const casePromises = new Map();
let catalogPromise;
let routeSerial = 0;

async function readJson(relativePath) {
  const response = await fetch(new URL(relativePath, siteRoot), {cache:'no-cache'});
  if (!response.ok) throw new Error(response.status === 404 ? '当前题库中无此记录，或网页数据尚未构建。' : '读取失败，请刷新页面重试。');
  return response.json();
}
async function readText(relativePath) {
  const response = await fetch(new URL(relativePath, siteRoot), {cache:'no-cache'});
  if (!response.ok) throw new Error('资料读取失败，请刷新页面重试。');
  return response.text();
}
function getCatalog() {
  if (!catalogPromise) catalogPromise = readJson('data/catalog.json').catch(error => {catalogPromise=null; throw error;});
  return catalogPromise;
}
function loadCase(id) {
  if (!casePromises.has(id)) casePromises.set(id, readJson(`data/cases/${encodeURIComponent(id)}.json`).catch(error => {casePromises.delete(id); throw error;}));
  return casePromises.get(id);
}
function navigate(hash) {
  if (location.hash === hash) route();
  else location.hash = hash;
}
function savedLibraryHash() {
  try {return sessionStorage.getItem('bridgeqa.libraryHash') || '#/library';}
  catch {return '#/library';}
}

async function renderInput(container, id) {
  const input = await readJson(`data/inputs/${encodeURIComponent(id)}.json`);
  if(!container.isConnected)return;
  document.title = `${input.question} · 只看题面 · BridgeQA`;
  const requirements = [['作答说明',input.instruction],['回答要求',input.answer_policy],['输出要求',input.output_contract]].filter(([,v])=>v != null);
  container.innerHTML = `<article class="bq-clean-input"><div class="bq-input-top"><a href="#/case/${encodeURIComponent(id)}">返回题目详情</a><div><button type="button" id="bq-copy-input">复制输入</button><button type="button" id="bq-download-input">下载输入</button></div></div><p class="bq-eyebrow">只看题面</p><h1>${esc(input.question)}</h1>${requirements.map(([label,value])=>`<section class="bq-input-requirements"><h2>${label}</h2><p>${esc(textValue(value))}</p></section>`).join('')}<h2 class="bq-clean-heading">给定材料</h2>${input.materials.length?input.materials.map((m,i)=>`<section class="bq-material"><div class="bq-material-head"><span>材料 ${i+1}</span><span>${esc(m.id)}</span></div><p class="bq-material-text">${esc(m.text)}</p></section>`).join(''):'<p>本记录不提供材料。</p>'}<footer class="bq-study-footer"><span>${esc(input.case_id)}</span><span id="bq-input-feedback" role="status"></span></footer></article>`;
  container.querySelector('#bq-download-input').addEventListener('click',()=>downloadJson(`${id}.json`,input));
  container.querySelector('#bq-copy-input').addEventListener('click',async()=>{
    try {await navigator.clipboard.writeText(JSON.stringify(input,null,2)); container.querySelector('#bq-input-feedback').textContent='已复制完整输入。';}
    catch {container.querySelector('#bq-input-feedback').textContent='浏览器未允许复制，请使用下载输入。';}
  });
}

async function route() {
  const serial = ++routeSerial;
  const url = new URL((location.hash.slice(1)||'/'), 'https://bridgeqa.local');
  const pieces = url.pathname.split('/').filter(Boolean);
  const screen = pieces[0] || 'home';
  const container = document.createElement('div');
  container.className='bq-screen';
  page.replaceChildren(container);
  page.setAttribute('aria-busy','true');
  container.innerHTML='<p class="bq-loading" role="status">正在加载…</p>';
  document.querySelectorAll('[data-nav]').forEach(link=>{
    const area = ['models','run','result'].includes(screen) ? 'models' : ['methods','document'].includes(screen) ? 'methods' : screen==='home' ? 'home' : 'library';
    const active = link.dataset.nav === area;
    link.classList.toggle('is-current',active);
    if(active)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
  });
  window.scrollTo({top:0,behavior:'instant'});
  try {
    const id = pieces[1] ? decodeURIComponent(pieces[1]) : '';
    if(id && !/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(id))throw new Error('当前题库中无此记录。');
    if(screen === 'input' && id) {
      await renderInput(container,id);
    } else {
      const catalog = await getCatalog();
      if(serial!==routeSerial)return;
      const context = {catalog,loadCase,readJson,readText,navigate,id,params:url.searchParams,libraryHash:savedLibraryHash()};
      if(screen==='home') {
        document.title='BridgeQA · 红楼梦多步问答';
        await renderHome(container,context);
      } else if(screen==='library') {
        document.title='题库 · BridgeQA';
        renderLibrary(container,context);
      } else if(screen==='case' && id) {
        const record=catalog.records.find(record=>record.case_id===id);
        if(!record)throw new Error('当前题库中无此记录。');
        document.title=`${record.question} · BridgeQA`;
        await renderDetail(container,context);
      } else if(screen==='group' && id) {
        await renderGroup(container,context);
      } else if(screen==='compare') {
        document.title='两题对照 · BridgeQA';
        await renderCompare(container,context);
      } else if(screen==='models') {
        document.title='模型实测 · BridgeQA';
        await renderModels(container,context);
      } else if(screen==='run' && id) {
        await renderRun(container,context);
      } else if(screen==='result' && id) {
        await renderResult(container,context);
      } else if(screen==='methods') {
        document.title='方法与评分 · BridgeQA';
        await renderMethods(container,context);
      } else if(screen==='document' && id) {
        await renderDocument(container,context);
      } else throw new Error('没有找到这个页面。');
    }
  } catch(error) {
    if(serial!==routeSerial)return;
    container.innerHTML=`<section class="bq-error" role="alert"><h1>暂时无法打开</h1><p>${esc(error.message)}</p><a href="#/library">返回题库</a><button type="button" id="bq-retry">重新加载</button></section>`;
    container.querySelector('#bq-retry').addEventListener('click',route);
  } finally {
    if(serial===routeSerial)page.setAttribute('aria-busy','false');
  }
}
window.addEventListener('hashchange',route);
document.querySelector('.bq-skip').addEventListener('click',event=>{
  event.preventDefault();
  page.focus({preventScroll:true});
  page.scrollIntoView({block:'start'});
});
route();
