export function timeAgo(iso?: string | null): string {
  if (!iso) return '—';
  const t = new Date(iso).getTime(); if (!Number.isFinite(t)) return '—';
  const diff = Date.now() - t;
  if (diff < 10000) return '刚刚';
  if (diff < 60000) return Math.floor(diff / 1000) + ' 秒前';
  if (diff < 3600000) return Math.floor(diff / 60000) + ' 分钟前';
  if (diff < 86400000) return Math.floor(diff / 3600000) + ' 小时前';
  if (diff < 86400000 * 7) return Math.floor(diff / 86400000) + ' 天前';
  return formatDate(iso, false);
}
export function formatDate(iso?: string | null, withYear = true): string {
  if (!iso) return '—'; const d = new Date(iso); if (Number.isNaN(d.getTime())) return '—';
  const parts = [d.getMonth() + 1 + '月' + d.getDate() + '日', String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')];
  return (withYear ? d.getFullYear() + '年' : '') + parts.join(' ');
}
export function formatDateTime(iso?: string | null): string {
  if (!iso) return '—'; const d = new Date(iso); if (Number.isNaN(d.getTime())) return '—';
  return d.getFullYear() + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + String(d.getDate()).padStart(2, '0') + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}
export function num(n?: number | null): string { return Number(n || 0).toLocaleString('zh-CN'); }
export function credits(n?: number | null): string { return Number(n || 0).toFixed(2); }
export function cost(n?: number | null): string { const v = Number(n || 0); return '$' + v.toFixed(v < 0.01 && v > 0 ? 5 : 2); }
export function tokens(n?: number | null): string { const v = Number(n || 0); if (v >= 1000000) return (v / 1000000).toFixed(v % 1000000 === 0 ? 0 : 1) + 'M'; if (v >= 1000) return (v / 1000).toFixed(v % 1000 === 0 ? 0 : 1) + 'K'; return String(v); }
export function duration(s?: number | null): string { const v = Math.round(Number(s || 0)); if (v < 60) return v + ' 秒'; if (v < 3600) return Math.floor(v / 60) + ' 分 ' + (v % 60) + ' 秒'; return Math.floor(v / 3600) + ' 小时 ' + Math.floor((v % 3600) / 60) + ' 分'; }
export function intervalText(m?: number | null): string { if (!m) return '仅手动运行'; if (m < 60) return '每 ' + m + ' 分钟'; if (m % 1440 === 0) return '每 ' + m / 1440 + ' 天'; if (m % 60 === 0) return '每 ' + m / 60 + ' 小时'; return '每 ' + m + ' 分钟'; }
export function shortId(id?: string): string { if (!id) return ''; return id.length > 18 ? id.slice(0, 15) + '…' : id; }
export function extractText(content: any): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.map((b: any) => b?.type === 'text' ? String(b.text || '') : '').join('');
}
export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    try { const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); return true; } catch { return false; }
  }
}
export function buildQuery(obj: Record<string, string | number | boolean | undefined | null>): string {
  const p = new URLSearchParams(); for (const [k, v] of Object.entries(obj)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  const s = p.toString(); return s ? '?' + s : '';
}
