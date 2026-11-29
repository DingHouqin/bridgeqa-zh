import {esc} from './shared.js';

export function safeLink(value) {
  const text = String(value || '');
  if (/^https?:\/\//i.test(text)) return text;
  if (/^data\/[\w./%\-\u0080-\uffff]+$/u.test(text) && !text.split('/').includes('..')) return text;
  return '';
}

export function renderMarkdown(text, linkMap = {}, documents = []) {
  const inline = value => String(value).split(/(\[[^\]]+\]\([^)]+\)|`[^`]+`|\*\*[^*]+\*\*)/g).map(part=>{
    const link=part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if(link){const target=linkMap[link[2]] || (/^https?:\/\//i.test(link[2])?link[2]:'');const [path]=target.split('#');const doc=documents.find(item=>item.path===path);const caseRoute=/^#\/case\/[A-Za-z0-9_-]+$/.test(target);const href=caseRoute?target:doc?`#/document/${encodeURIComponent(doc.id)}`:/^https?:/.test(target)?safeLink(target):safeLink(path);return href?`<a href="${esc(href)}"${/^https?:/.test(href)?' target="_blank" rel="noopener noreferrer"':''}>${esc(link[1])}</a>`:esc(link[1]);}
    if(part.startsWith('**')&&part.endsWith('**'))return `<strong>${esc(part.slice(2,-2))}</strong>`;
    if(part.startsWith('`')&&part.endsWith('`'))return `<code>${esc(part.slice(1,-1))}</code>`;
    return esc(part);
  }).join('');
  const lines=String(text).replace(/\r/g,'').split('\n');let html='',code=null,table=[];
  const flushTable=()=>{if(!table.length)return;const rows=table.filter(row=>!/^\|?[\s:|\-]+\|?$/.test(row)).map(row=>row.replace(/^\||\|$/g,'').split('|').map(cell=>cell.trim()));html+=`<div class="bq-table-wrap"><table>${rows.map((row,i)=>`<tr>${row.map(cell=>`<${i?'td':'th'}>${inline(cell)}</${i?'td':'th'}>`).join('')}</tr>`).join('')}</table></div>`;table=[];};
  for(const line of lines){
    if(/^\s*(```|~~~)/.test(line)){flushTable();if(code!==null){html+=`<pre class="bq-document-copy">${esc(code.join('\n'))}</pre>`;code=null;}else code=[];continue;}
    if(code!==null){code.push(line);continue;}
    if(/^\s*\|/.test(line)){table.push(line.trim());continue;}
    flushTable();
    const heading=line.match(/^(#{1,6})\s+(.+)$/);if(heading){const level=Math.min(heading[1].length+1,6);html+=`<h${level}>${inline(heading[2])}</h${level}>`;continue;}
    if(/^\s*$/.test(line))continue;
    const list=line.match(/^\s*(?:[-*]|\d+\.)\s+(.*)$/);html+=`<p${list?' class="bq-document-list"':''}>${list?'• ':''}${inline(list?list[1]:line)}</p>`;
  }
  flushTable();if(code!==null)html+=`<pre class="bq-document-copy">${esc(code.join('\n'))}</pre>`;return html;
}
export async function renderDocument(container,{id,readJson,readText}) {
  const resources=await readJson('data/documents.json');const doc=resources.documents.find(item=>item.id===id);
  if(!doc)throw new Error('没有找到这份说明文档。');
  const text=await readText(doc.path);if(!container.isConnected)return;
  document.title=`${doc.title} · BridgeQA`;
  container.innerHTML=`<article class="bq-guide-page"><header class="bq-page-title"><a href="#/methods">返回方法与评分</a><p class="bq-eyebrow">现有项目文档</p><h1>${esc(doc.title)}</h1><p class="bq-fine-note">保留文档原有日期、历史批次口径及范围；当前在库数量以题库与模型实测页面为准。</p><a class="bq-secondary" href="${esc(safeLink(doc.path))}" download>下载原文</a></header><div class="bq-resource-content bq-document-rendered">${renderMarkdown(text,doc.link_map,resources.documents)}</div></article>`;
}
