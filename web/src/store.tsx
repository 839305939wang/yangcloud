import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { ApiError, AUTH_UNAUTHORIZED_EVENT, authApi, consoleApi, errorMessage } from './api';
import type { AuthStatus, Boot } from './types';

type ToastKind = 'success' | 'error' | 'info';
type ToastItem = { id: number; message: string; kind: ToastKind };
type AppContextValue = {
  boot: Boot | null; bootError: string | null; loading: boolean;
  auth: AuthStatus | null; authChecking: boolean; authError: string | null;
  refreshBoot: () => Promise<Boot | null>; refreshAuth: () => Promise<AuthStatus | null>; logout: () => Promise<void>;
  toast: (message: string, kind?: ToastKind) => void;
};

const Ctx = createContext<AppContextValue | null>(null);
let seq = 0;

export function AppProvider({ children }: { children: ReactNode }) {
  const [boot, setBoot] = useState<Boot | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [auth, setAuth] = useState<AuthStatus | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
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
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        setAuth(a => a ? { ...a, authenticated: false } : { setupRequired: false, authenticated: false, registrationEnabled: false });
        setBoot(null); setBootError(null);
      } else setBootError(errorMessage(e));
      return null;
    } finally { setLoading(false); }
  }, []);

  const refreshAuth = useCallback(async (): Promise<AuthStatus | null> => {
    setAuthChecking(true); setAuthError(null);
    try {
      const s = await authApi<AuthStatus>('/status');
      setAuth(s);
      if (s.authenticated) await refreshBoot();
      else { setBoot(null); setBootError(null); setLoading(false); }
      return s;
    } catch (e) { setAuthError(errorMessage(e)); return null; }
    finally { setAuthChecking(false); }
  }, [refreshBoot]);

  const logout = useCallback(async () => {
    try { await authApi('/logout', { method: 'POST' }); } catch { /* the local state is cleared even if the session already expired */ }
    setAuth(a => a ? { ...a, authenticated: false } : { setupRequired: false, authenticated: false, registrationEnabled: false });
    setBoot(null); setBootError(null); setLoading(false);
  }, []);

  useEffect(() => { void refreshAuth(); }, [refreshAuth]);
  useEffect(() => {
    const onUnauthorized = () => {
      setAuth(a => a ? { ...a, authenticated: false } : { setupRequired: false, authenticated: false, registrationEnabled: false });
      setBoot(null); setBootError(null); setLoading(false);
    };
    window.addEventListener(AUTH_UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(AUTH_UNAUTHORIZED_EVENT, onUnauthorized);
  }, []);

  return (
    <Ctx.Provider value={{ boot, bootError, loading, auth, authChecking, authError, refreshBoot, refreshAuth, logout, toast }}>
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
