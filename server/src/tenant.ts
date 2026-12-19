import { AsyncLocalStorage } from 'node:async_hooks';

export type AuthKind = 'session' | 'api_key' | 'system';
export type RequestContext = {
  workspaceId: string;
  userId?: string | null;
  role?: string | null;
  auth?: AuthKind;
  sessionId?: string | null;
};

const storage = new AsyncLocalStorage<RequestContext>();

export function currentContext(): RequestContext | undefined { return storage.getStore(); }

/** Every tenant-owned database helper requires an explicit request context. */
export function currentWorkspaceId(): string {
  const ctx = storage.getStore();
  if (!ctx) throw new Error('Tenant context is missing for a workspace operation');
  return ctx.workspaceId;
}

export function runWithContext<T>(ctx: RequestContext, fn: () => T): T {
  return storage.run(ctx, fn);
}
