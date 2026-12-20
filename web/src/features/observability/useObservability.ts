import { useEffect, useRef, useState } from 'react';
import { consoleApi, errorMessage } from '../../api';
import { buildQuery } from '../../util';
import type { ObservabilityOverview, RequestLogPage } from './model';

export type RequestLogFilters = { q: string; method: string; statusClass: string; page: number; pageSize: number };

export function useObservabilityOverview(windowMinutes: number, refreshToken: number) {
  const [data, setData] = useState<ObservabilityOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const dataRef = useRef<ObservabilityOverview | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    const mine = ++seq.current;
    const ctrl = new AbortController();
    setError('');
    if (dataRef.current) setRefreshing(true); else setLoading(true);
    consoleApi<ObservabilityOverview>('/observability/overview' + buildQuery({ window: windowMinutes }), { signal: ctrl.signal })
      .then(result => {
        if (mine !== seq.current) return;
        dataRef.current = result; setData(result); setError('');
      })
      .catch(e => {
        if (ctrl.signal.aborted || mine !== seq.current) return;
        setError(errorMessage(e));
      })
      .finally(() => {
        if (mine !== seq.current) return;
        setLoading(false); setRefreshing(false);
      });
    return () => { ctrl.abort(); };
  }, [windowMinutes, refreshToken]);

  function reset(): void {
    seq.current += 1;
    dataRef.current = null;
    setData(null); setError(''); setLoading(true); setRefreshing(false);
  }
  return { data, loading, refreshing, error, reset };
}

export function useRequestLogs(filters: RequestLogFilters, refreshToken: number) {
  const [page, setPage] = useState<RequestLogPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [localTick, setLocalTick] = useState(0);
  const pageRef = useRef<RequestLogPage | null>(null);
  const seq = useRef(0);
  const q = filters.q; const method = filters.method; const statusClass = filters.statusClass; const pageNumber = filters.page; const pageSize = filters.pageSize;

  useEffect(() => {
    const mine = ++seq.current;
    const ctrl = new AbortController();
    setError('');
    if (pageRef.current) setRefreshing(true); else setLoading(true);
    const timer = window.setTimeout(() => {
      consoleApi<RequestLogPage>('/observability/logs' + buildQuery({ q: q.trim(), method, status_class: statusClass, page: pageNumber, page_size: pageSize, scope: 'api' }), { signal: ctrl.signal })
        .then(result => {
          if (mine !== seq.current) return;
          pageRef.current = result; setPage(result); setError('');
        })
        .catch(e => {
          if (ctrl.signal.aborted || mine !== seq.current) return;
          setError(errorMessage(e));
        })
        .finally(() => {
          if (mine !== seq.current) return;
          setLoading(false); setRefreshing(false);
        });
    }, 240);
    return () => { window.clearTimeout(timer); ctrl.abort(); };
  }, [q, method, statusClass, pageNumber, pageSize, refreshToken, localTick]);

  return { page, loading, refreshing, error, retry: () => setLocalTick(n => n + 1) };
}
