/** URL-backed saved-answer browsing state. Only known fields survive and defaults stay out of links. */
export const BOOKMARK_BROWSE_PAGE_SIZES = [10, 20, 50] as const;
export const BOOKMARK_BROWSE_DEFAULT_PAGE_SIZE = 10;
export const BOOKMARK_BROWSE_QUERY_MAX_CHARS = 120;
export type BookmarkBrowse = { q: string; page: number; pageSize: number };

export function parseBookmarkBrowse(search: string): BookmarkBrowse {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const q = (params.get('q') ?? '').trim().slice(0, BOOKMARK_BROWSE_QUERY_MAX_CHARS);
  const rawPage = params.get('page');
  const page = rawPage && /^\d{1,6}$/.test(rawPage) ? Math.min(999999, Math.max(1, Number(rawPage))) : 1;
  const rawSize = Number(params.get('page_size'));
  const pageSize = (BOOKMARK_BROWSE_PAGE_SIZES as readonly number[]).includes(rawSize) ? rawSize : BOOKMARK_BROWSE_DEFAULT_PAGE_SIZE;
  return { q, page, pageSize };
}

export function bookmarkBrowseSearch(input: BookmarkBrowse): string {
  const params = new URLSearchParams();
  const q = input.q.trim().slice(0, BOOKMARK_BROWSE_QUERY_MAX_CHARS);
  if (q) params.set('q', q);
  if (input.page > 1) params.set('page', String(Math.floor(input.page)));
  if (input.pageSize !== BOOKMARK_BROWSE_DEFAULT_PAGE_SIZE) params.set('page_size', String(input.pageSize));
  const value = params.toString();
  return value ? '?' + value : '';
}

export function bookmarkBrowseHref(input: BookmarkBrowse): string {
  return '/bookmarks' + bookmarkBrowseSearch(input);
}

export function bookmarkBrowseDetailHref(input: BookmarkBrowse, bookmarkId: string): string {
  return '/bookmarks/' + encodeURIComponent(bookmarkId) + bookmarkBrowseSearch(input);
}
