import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '../api';
import type { PageInfo, PageResponse } from '../types';

export function useDebouncedValue<T>(value: T, delay = 240): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => { const timer = window.setTimeout(() => setDebounced(value), delay); return () => window.clearTimeout(timer); }, [value, delay]);
  return debounced;
}

export type PagedQuery<T, R extends PageResponse<T> = PageResponse<T>> = {
  data: T[]; pagination: PageInfo | null; response: R | null; page: number; pageSize: number;
  setPage: (page: number) => void; setPageSize: (size: number) => void; reload: () => void; loading: boolean; error: string;
};

/** One-based server pagination. A shrinking result set (for example after a delete) moves back to its last valid page. */
export function usePagedQuery<T, R extends PageResponse<T> = PageResponse<T>>(fetchPage: (page: number, size: number, signal: AbortSignal) => Promise<R>, deps: readonly unknown[], initialSize = 10, initialPage = 1): PagedQuery<T, R> {
  const [page, setPageState] = useState(() => Math.max(1, Math.floor(initialPage) || 1)); const [pageSize, setPageSizeState] = useState(initialSize);
  const [result, setResult] = useState<R | null>(null); const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [tick, setTick] = useState(0);
  const fetchRef = useRef(fetchPage); fetchRef.current = fetchPage;
  useEffect(() => {
    const ctrl = new AbortController(); let active = true; setLoading(true); setError('');
    fetchRef.current(page, pageSize, ctrl.signal).then(res => {
      if (!active) return; const last = Math.max(1, res.pagination.total_pages);
      if (page > last) { setPageState(last); return; }
      setResult(res);
    }).catch(e => { if (active && !ctrl.signal.aborted) setError(errorMessage(e)); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; ctrl.abort(); };
  }, [...deps, page, pageSize, tick]);
  return {
    data: result?.data || [], pagination: result?.pagination || null, response: result, page, pageSize, loading, error,
    setPage: (next: number) => setPageState(Math.max(1, Math.floor(next))),
    setPageSize: (next: number) => { setPageSizeState(next); setPageState(1); },
    reload: () => setTick(value => value + 1),
  };
}

export function clientPage<T>(items: T[], page: number, pageSize: number): { items: T[]; pagination: PageInfo } {
  const total = items.length; const total_pages = Math.max(1, Math.ceil(total / pageSize)); const current = Math.min(total_pages, Math.max(1, Math.floor(page)));
  return { items: items.slice((current - 1) * pageSize, current * pageSize), pagination: { page: current, page_size: pageSize, total, total_pages, has_previous: current > 1, has_next: current < total_pages } };
}
