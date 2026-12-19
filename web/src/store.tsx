import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { consoleApi, errorMessage } from './api';
import type { Boot } from './types';

type ToastKind = 'success' | 'error' | 'info';
type ToastItem = { id: number; message: string; kind: ToastKind };
type AppContextValue = {
  boot: Boot | null; bootError: string | null; loading: boolean;
  refreshBoot: () => Promise<Boot | null>; toast: (message: string, kind?: ToastKind) => void;
};

const Ctx = createContext<AppContextValue | null>(null);
let seq = 0;

export function AppProvider({ children }: { children: ReactNode }) {
  const [boot, setBoot] = useState<Boot | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const toast = useCallback((message: string, kind: ToastKind = 'success') => {
    const id = ++seq;
    setToasts(t => [...t.slice(-3), { id, message, kind }]);
    window.setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), kind === 'error' ? 6000 : 3600);
  }, []);

  const refreshBoot = useCallback(async (): Promise<Boot | null> => {
    setLoading(true);
    try {
      const b = await consoleApi<Boot>('/bootstrap');
      setBoot(b); setBootError(null); return b;
    } catch (e) { setBootError(errorMessage(e)); return null; }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void refreshBoot(); }, [refreshBoot]);

  return (
    <Ctx.Provider value={{ boot, bootError, loading, refreshBoot, toast }}>
      {children}
      <div className="toast-viewport" aria-live="polite">
        {toasts.map(t => (
          <div key={t.id} className={'toast toast-' + t.kind}>
            <span className="toast-mark">{t.kind === 'success' ? '✓' : t.kind === 'error' ? '!' : 'i'}</span>
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export function useApp(): AppContextValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp must be used inside AppProvider');
  return v;
}
