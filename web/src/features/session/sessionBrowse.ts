/** URL-backed Sessions directory state. Known fields only; defaults stay out of URLs. */
export const SESSION_BROWSE_TABS = ['all', 'active', 'idle', 'archived'] as const;
export type SessionBrowseTab = (typeof SESSION_BROWSE_TABS)[number];
export const SESSION_BROWSE_PAGE_SIZES = [10, 20, 50] as const;
export const SESSION_BROWSE_DEFAULT_PAGE_SIZE = 10;
export const SESSION_BROWSE_QUERY_MAX_CHARS = 120;
export type SessionBrowse = { q: string; tab: SessionBrowseTab; page: number; pageSize: number };

export function parseSessionBrowse(search: string): SessionBrowse {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const q = (params.get('q') ?? '').trim().slice(0, SESSION_BROWSE_QUERY_MAX_CHARS);
  const rawTab = params.get('tab');
  const tab = (SESSION_BROWSE_TABS as readonly string[]).includes(rawTab ?? '') ? rawTab as SessionBrowseTab : 'all';
  const rawPage = params.get('page');
  const page = rawPage && /^\d{1,6}$/.test(rawPage) ? Math.min(999999, Math.max(1, Number(rawPage))) : 1;
  const rawSize = Number(params.get('page_size'));
  const pageSize = (SESSION_BROWSE_PAGE_SIZES as readonly number[]).includes(rawSize) ? rawSize : SESSION_BROWSE_DEFAULT_PAGE_SIZE;
  return { q, tab, page, pageSize };
}

export function sessionBrowseSearch(input: SessionBrowse): string {
  const params = new URLSearchParams();
  const q = input.q.trim().slice(0, SESSION_BROWSE_QUERY_MAX_CHARS);
  if (q) params.set('q', q);
  if (input.tab !== 'all') params.set('tab', input.tab);
  if (input.page > 1) params.set('page', String(Math.floor(input.page)));
  if (input.pageSize !== SESSION_BROWSE_DEFAULT_PAGE_SIZE) params.set('page_size', String(input.pageSize));
  const value = params.toString();
  return value ? '?' + value : '';
}

export function sessionBrowseHref(input: SessionBrowse): string {
  return '/sessions' + sessionBrowseSearch(input);
}

/** Update only the directory fields while keeping unrelated params such as new/agent/environment/memory. */
export function mergeSessionBrowseSearch(search: string, input: SessionBrowse): string {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  for (const key of ['q', 'tab', 'page', 'page_size']) params.delete(key);
  const canonical = new URLSearchParams(sessionBrowseSearch(input));
  for (const [key, value] of canonical) params.set(key, value);
  const value = params.toString();
  return value ? '?' + value : '';
}

/** Only accept a same-app Sessions directory path, canonicalised to known fields. */
export function sessionBrowseReturnTo(value: unknown): string {
  if (typeof value !== 'string' || value.length > 2000) return '/sessions';
  if (value === '/sessions' || value.startsWith('/sessions?')) return sessionBrowseHref(parseSessionBrowse(value.slice(value.indexOf('?'))));
  return '/sessions';
}

/** The shell-level New session action keeps a filtered Sessions directory when it is already open. */
export function sessionBrowseNewHref(pathname: string, search: string): string {
  if (pathname !== '/sessions') return '/sessions?new=1';
  const params = new URLSearchParams(mergeSessionBrowseSearch(search, parseSessionBrowse(search)));
  params.set('new', '1');
  return '/sessions?' + params.toString();
}
