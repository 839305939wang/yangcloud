import { useCallback, useEffect, useState } from 'react';
import { consoleApi, errorMessage } from '../../api';
import type { ArchitectureSnapshot } from './model';

export const ARCHITECTURE_POLL_MS = 4000;

type ArchitectureState = { data: ArchitectureSnapshot | null; loading: boolean; refreshing: boolean; error: string | null; lastUpdatedAt: number | null };

/** Polls a bounded metadata snapshot. The previous snapshot stays visible when a refresh fails. */
export function useArchitecture(windowSeconds: number) {
  const [nonce, setNonce] = useState(0);
  const [state, setState] = useState<ArchitectureState>({ data: null, loading: true, refreshing: false, error: null, lastUpdatedAt: null });
  const refresh = useCallback(() => setNonce(value => value + 1), []);

  useEffect(() => {
    let disposed = false;
    let controller: AbortController | null = null;
    setState(previous => {
      const sameWindow = previous.data?.window.seconds === windowSeconds;
      return { data: sameWindow ? previous.data : null, loading: !sameWindow || !previous.data, refreshing: false, error: null, lastUpdatedAt: sameWindow ? previous.lastUpdatedAt : null };
    });
    const load = async (silent: boolean) => {
      controller?.abort();
      const current = new AbortController();
      controller = current;
      if (!silent) setState(previous => ({ ...previous, loading: !previous.data, refreshing: !!previous.data }));
      try {
        const data = await consoleApi<ArchitectureSnapshot>('/architecture/overview?window=' + windowSeconds, { signal: current.signal });
        if (disposed || current.signal.aborted) return;
        setState({ data, loading: false, refreshing: false, error: null, lastUpdatedAt: Date.now() });
      } catch (cause) {
        if (disposed || current.signal.aborted) return;
        setState(previous => ({ ...previous, loading: false, refreshing: false, error: errorMessage(cause) }));
      }
    };
    void load(false);
    const onVisible = () => { if (document.visibilityState === 'visible' && !disposed) void load(true); };
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible' && !disposed) void load(true); }, ARCHITECTURE_POLL_MS);
    document.addEventListener('visibilitychange', onVisible);
    return () => { disposed = true; controller?.abort(); window.clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [windowSeconds, nonce]);

  return { ...state, refresh };
}
