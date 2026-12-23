import type { ApiEvent } from '../../types';
import { isLeakedToolProtocol } from './finalAnswer';
import { textOf } from './sessionModel';

// Read-only browser projection of successful native web tool records attached to one
// canonical readable answer. It is not a citation check or a claim about answer accuracy.
export type WebSourceKind = 'original' | 'search';
export type WebSource = { url: string; title: string; domain: string; kind: WebSourceKind };
export type TurnWebSources = {
  searchCalls: number;
  fetchCalls: number;
  sources: WebSource[];
  total: number;
  omitted: number;
};

export const MAX_VISIBLE_WEB_SOURCES = 4;
export const MAX_RECORDED_WEB_SOURCES = 12;
const MAX_TITLE_CHARS = 160;
const RESET_TYPES = new Set(['user.message', 'session.status_idle', 'session.status_terminated', 'session.error']);

function cleanTitle(value: unknown): string {
  const chars = Array.from(String(value ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim());
  return chars.slice(0, MAX_TITLE_CHARS).join('') + (chars.length > MAX_TITLE_CHARS ? '…' : '');
}

function isPublicHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.home.arpa')) return false;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    const parts = host.split('.').map(Number);
    if (parts.some(part => part > 255)) return false;
    if (parts[0] === 0 || parts[0] === 10 || parts[0] === 127 || parts[0] >= 224) return false;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return false;
    if (parts[0] === 169 && parts[1] === 254) return false;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return false;
    if (parts[0] === 192 && parts[1] === 168) return false;
    return true;
  }
  if (host.includes(':')) {
    if (host === '::' || host === '::1' || host.startsWith('fc') || host.startsWith('fd') || /^fe[89ab]/.test(host)) return false;
    return /^[23][0-9a-f]{3}:/.test(host);
  }
  return host.includes('.');
}

export function normalizeWebSourceUrl(raw: unknown): { url: string; domain: string } | null {
  try {
    const parsed = new URL(String(raw ?? '').trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname || parsed.username || parsed.password || !isPublicHostname(parsed.hostname)) return null;
    parsed.hash = '';
    return { url: parsed.href, domain: parsed.hostname.replace(/^www\./, '') };
  } catch { return null; }
}

function parseFetchResult(text: string): Omit<WebSource, 'kind'> | null {
  const lines = text.split(/\r?\n/);
  if (!lines[0]?.startsWith('以下是从公开网页提取的外部资料')) return null;
  let target: { url: string; domain: string } | null = null; let title = '';
  for (const line of lines.slice(0, 8)) {
    if (line.startsWith('来源：')) target = normalizeWebSourceUrl(line.slice(3));
    else if (line.startsWith('标题：')) title = cleanTitle(line.slice(3));
  }
  if (!target) return null;
  return { ...target, title: title || target.domain };
}

function parseSearchResult(text: string): Array<Omit<WebSource, 'kind'>> {
  const lines = text.split(/\r?\n/);
  if (!lines[0]?.startsWith('以下是第三方搜索引擎 DuckDuckGo 的公开搜索结果摘要')) return [];
  const results: Array<Omit<WebSource, 'kind'>> = [];
  for (let i = 0; i < lines.length; i++) {
    const heading = /^\d+\.\s+(.+)$/.exec(lines[i]);
    if (!heading) continue;
    let j = i + 1; while (j < lines.length && !lines[j].trim()) j++;
    const target = normalizeWebSourceUrl(lines[j]);
    if (!target) continue;
    results.push({ ...target, title: cleanTitle(heading[1]) || target.domain });
    i = j;
  }
  return results;
}

export function webSourceSummary(data: TurnWebSources): string {
  const parts: string[] = [];
  if (data.searchCalls > 0) parts.push(data.searchCalls + ' 次搜索');
  if (data.fetchCalls > 0) parts.push(data.fetchCalls + ' 次读取原文');
  if (data.total > 0) parts.push(data.total + ' 个来源');
  return parts.join(' · ');
}

export function webSourcesByAnswer(events: ApiEvent[], toolResults: Record<string, ApiEvent>): Map<string, TurnWebSources> {
  const attached = new Map<string, TurnWebSources>();
  let sources = new Map<string, WebSource>();
  let searchCalls = 0; let fetchCalls = 0;
  const reset = () => { sources = new Map(); searchCalls = 0; fetchCalls = 0; };
  const add = (source: WebSource) => {
    const previous = sources.get(source.url);
    if (!previous) { sources.set(source.url, source); return; }
    if (source.kind === 'original') {
      const title = source.title !== source.domain ? source.title : previous.title;
      sources.set(source.url, { ...source, title: title || source.title });
    } else if (previous.title === previous.domain && source.title !== source.domain) {
      sources.set(source.url, { ...previous, title: source.title });
    }
  };
  for (const event of events) {
    if (RESET_TYPES.has(event.type)) { reset(); continue; }
    if (event.type === 'agent.tool_use' && (event.name === 'WebSearch' || event.name === 'WebFetch')) {
      const result = toolResults[event.id];
      if (!result || result.is_error) continue;
      const text = textOf(result.content);
      if (event.name === 'WebFetch') {
        const parsed = parseFetchResult(text);
        if (!parsed) continue;
        fetchCalls++; add({ ...parsed, kind: 'original' });
      } else {
        const parsed = parseSearchResult(text);
        if (!parsed.length) continue;
        searchCalls++; for (const item of parsed) add({ ...item, kind: 'search' });
      }
      continue;
    }
    if (event.type === 'agent.message') {
      const text = textOf(event.content);
      const readable = !!text.trim() && !isLeakedToolProtocol(text);
      if (readable && sources.size) {
        const all = Array.from(sources.values());
        const ordered = [...all.filter(item => item.kind === 'original'), ...all.filter(item => item.kind === 'search')];
        const recorded = ordered.slice(0, MAX_RECORDED_WEB_SOURCES);
        attached.set(event.id, { searchCalls, fetchCalls, sources: recorded, total: all.length, omitted: all.length - recorded.length });
      }
      // Intermediate progress notes and the final answer share the user turn. Snapshot the
      // accumulated evidence for each readable message; only turn boundaries clear it.
    }
  }
  return attached;
}
