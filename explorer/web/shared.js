export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
}
export function textValue(value) {
  if (value == null) return '';
  if (Array.isArray(value)) return value.map(textValue).join(' · ');
  if (typeof value === 'object') return JSON.stringify(value, null, 2);
  return String(value);
}
export function labelFor(dictionary, key) {
  const value = dictionary?.[key];
  return typeof value === 'string' ? value : value?.label || value?.title || String(key ?? '未登记');
}
export function roleLabel(role) {
  return {mother:'基础题',variant:'其他出法',diagnostic:'检查题',independent_step:'拆分小题'}[role] || '未登记';
}
export function recordStatus(status) {
  return {unrun:'未运行',completed:'有完整历史作答',technical_missing:'技术缺失'}[status] || '未登记';
}
export function downloadJson(name, value) {
  downloadText(name, JSON.stringify(value, null, 2)+'\n', 'application/json;charset=utf-8');
}
export function downloadText(name, text, type = 'application/x-ndjson;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([text], {type}));
  const link = document.createElement('a');
  link.href = url; link.download = name; document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
