import {esc, textValue, recordStatus} from './shared.js';

export async function renderHome(container, {catalog, loadCase, navigate}) {
  const short = await loadCase('Q0ac46acceb3a');
  const {input, reference} = short;
  const baseCount = catalog.meta.roles.mother;
  const completed = catalog.meta.model_statuses.completed;
  const shortStatus = recordStatus(catalog.records.find(record => record.case_id === input.case_id)?.run_status);
  container.innerHTML = `
    <section aria-label="项目概览">
      <div class="bq-hero">
        <div class="bq-hero-copy"><p class="bq-eyebrow">中文多步问答与证据研究</p><h1>答案之外，<br>看清每一步的依据。</h1><p class="bq-lede">从《红楼梦》的给定材料出发，组合人物、事件与关系线索，观察模型如何回答，又在哪里失去依据。</p><div class="bq-hero-actions"><button class="bq-primary" data-go="#/library" type="button">浏览题库</button><a href="#/models">查看实测</a></div></div>
        <dl class="bq-hero-stats"><div><dt>基础题</dt><dd>${baseCount}<span>道</span></dd></div><div><dt>内容方向</dt><dd>${catalog.directions.length}<span>类</span></dd></div><div><dt>历史完整作答</dt><dd>${completed}<span>份</span></dd></div></dl>
      </div>
      <div class="bq-home-example">
        <div class="bq-example-question"><p class="bq-eyebrow">先读一道题</p><h2>从排行认出人物，再找到她认可的谜底。</h2><p class="bq-example-full">${esc(input.question)}</p><div class="bq-meta">${esc(reference.direction_label)}<span>${input.materials.length}份材料</span><span>${esc(shortStatus)}</span></div><button class="bq-secondary" type="button" data-go="#/case/${encodeURIComponent(input.case_id)}">进入完整题目</button></div>
        <div class="bq-example-reading"><div class="bq-section-caption"><span>本题实际材料</span><span>现代文 · 完整内容</span></div>${input.materials.map(m=>`<div class="bq-mini-material"><span>${esc(m.id)}</span><p>${esc(m.text)}</p></div>`).join('')}<details class="bq-home-answer"><summary>查看参考答案与依据</summary><div><p class="bq-answer">${esc(textValue(reference.answer))}</p>${(reference.proof||[]).map(p=>`<p class="bq-proof-note">${esc(p.claim)}〔${esc(p.material_ids.join('、'))}〕</p>`).join('')}</div></details></div>
      </div>
      <section class="bq-home-directions"><div class="bq-section-head"><div><p class="bq-eyebrow">按内容选题</p><h2>从你感兴趣的线索开始</h2></div><p class="bq-muted">以下数量均为基础题数</p></div><div class="bq-direction-grid">${catalog.directions.map(d=>`<button type="button" class="bq-direction-item" data-go="#/library?direction=${encodeURIComponent(d.id)}"><span>${esc(d.label)}</span><span>${d.base_count}</span></button>`).join('')}</div></section>
      <section class="bq-feature"><div><p class="bq-eyebrow">一份真实的历史作答</p><h2>答对了人物，证明就一定成立吗？</h2><p>同一道题中，答案可以正确，说明中却仍可能多出一条没有材料支持的关系。</p></div><button class="bq-secondary" type="button" data-go="#/case/q-83de9c2a1fc7?tab=history">阅读这个案例</button></section>
      <nav class="bq-home-paths" aria-label="了解方法"><a href="#/methods">如何构题与判分</a></nav>
      <footer class="bq-footer"><span>依据材料作答，保留证据与边界。</span><small>当前为开发与协议验证材料；统一格式后未重新实测，历史结果不合成跨协议总分。</small></footer>
    </section>`;
  container.addEventListener('click', e => {
    const button = e.target.closest('[data-go]');
    if (button) navigate(button.dataset.go);
  });
}
