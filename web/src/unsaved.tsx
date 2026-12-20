import { createContext, useCallback, useContext, useEffect, useId, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import { useBlocker } from 'react-router-dom';
import { ConfirmModal } from './ui/Modal';

export type LeaveGuardOptions = {
  title?: string;
  description: ReactNode;
  confirmLabel?: string;
};
type GuardOptionsRef = { current: LeaveGuardOptions };
type GuardContextValue = {
  register: (id: string, options: GuardOptionsRef) => void;
  unregister: (id: string) => void;
  /** Run a non-navigation destructive action (such as signing out) after one explicit confirmation. */
  guardAction: (action: () => void | Promise<void>, options: LeaveGuardOptions) => void;
};

const GuardContext = createContext<GuardContextValue | null>(null);

/** One data-router blocker and one confirmation dialog serve every editor in the console. */
export function UnsavedChangesProvider({ children }: { children: ReactNode }) {
  const guards = useRef(new Map<string, GuardOptionsRef>());
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  const pendingAction = useRef<{ run: () => void | Promise<void>; options: LeaveGuardOptions } | null>(null);
  const [, refreshPending] = useReducer((n: number) => n + 1, 0);
  const register = useCallback((id: string, options: GuardOptionsRef) => {
    if (guards.current.has(id)) return;
    guards.current.set(id, options); refresh();
  }, []);
  const unregister = useCallback((id: string) => {
    if (guards.current.delete(id)) refresh();
  }, []);
  const blocker = useBlocker(({ currentLocation, nextLocation }) => (
    (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search) && guards.current.size > 0
  ));
  const guardAction = useCallback((run: () => void | Promise<void>, options: LeaveGuardOptions) => {
    if (guards.current.size === 0) { void run(); return; }
    pendingAction.current = { run, options };
    refreshPending();
  }, []);
  const cancelAction = useCallback(() => { pendingAction.current = null; refreshPending(); }, []);
  const confirmAction = useCallback(() => {
    const pending = pendingAction.current;
    pendingAction.current = null;
    if (!pending) return;
    // The user explicitly chose to discard: release every guard before logout/navigation unmounts the editors.
    guards.current.clear();
    refresh();
    refreshPending();
    void pending.run();
  }, []);
  const context = useMemo(() => ({ register, unregister, guardAction }), [register, unregister, guardAction]);
  const active = Array.from(guards.current.values());
  const guard = active[active.length - 1]?.current;
  const pending = pendingAction.current;

  // Blocker beforeunload covers modern browsers; registering explicitly also covers the history fallback.
  useEffect(() => {
    if (!active.length) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [active.length]);

  return <GuardContext.Provider value={context}>
    {children}
    <ConfirmModal
      open={blocker.state === 'blocked'}
      onClose={() => { if (blocker.state === 'blocked') blocker.reset(); }}
      onConfirm={() => { if (blocker.state === 'blocked') blocker.proceed(); }}
      title={guard?.title || '离开未保存的修改？'}
      description={guard?.description || '当前页面有尚未保存的修改。离开后这些修改会丢失，且无法恢复。'}
      confirmLabel={guard?.confirmLabel || '放弃修改并离开'}
      danger
    />
    <ConfirmModal
      open={!!pending}
      onClose={cancelAction}
      onConfirm={confirmAction}
      title={pending?.options.title || '放弃未保存的修改？'}
      description={pending?.options.description || '当前页面有尚未保存的修改。继续后这些修改会丢失，且无法恢复。'}
      confirmLabel={pending?.options.confirmLabel || '放弃修改并继续'}
      danger
    />
  </GuardContext.Provider>;
}

/** Register a live leave guard while `when` is true. Call the returned release() only after a successful save/action before navigating. */
export function useUnsavedChanges(when: boolean, options: LeaveGuardOptions): () => void {
  const context = useContext(GuardContext);
  if (!context) throw new Error('useUnsavedChanges must be used inside UnsavedChangesProvider');
  const id = useId();
  const optionsRef = useRef(options);
  optionsRef.current = options;
  useEffect(() => {
    if (!when) return;
    context.register(id, optionsRef);
    return () => context.unregister(id);
  }, [when, id, context]);
  return useCallback(() => context.unregister(id), [context, id]);
}

/** For exits that do not navigate first, e.g. signing out. Shows the shared confirmation when any editor is dirty. */
export function useGuardedAction(): (action: () => void | Promise<void>, options: LeaveGuardOptions) => void {
  const context = useContext(GuardContext);
  if (!context) throw new Error('useGuardedAction must be used inside UnsavedChangesProvider');
  return context.guardAction;
}
