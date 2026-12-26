import { parseJson } from './util.ts';

export type SessionMemoryStoreResult =
  | { ok: true; memoryStoreId: string | null }
  | { ok: false; code: 'invalid_memory_store_id'; message: string };

/** Validate only the shape here; existence and workspace scope are checked by the route. */
export function normalizeSessionMemoryStore(value: unknown): SessionMemoryStoreResult {
  if (value === null) return { ok: true, memoryStoreId: null };
  if (typeof value !== 'string') return { ok: false, code: 'invalid_memory_store_id', message: 'memory_store_id 必须是非空的记忆库 ID，或 null（不使用记忆库）。' };
  const memoryStoreId = value.trim();
  if (!memoryStoreId) return { ok: false, code: 'invalid_memory_store_id', message: 'memory_store_id 必须是非空的记忆库 ID，或 null（不使用记忆库）。' };
  return { ok: true, memoryStoreId };
}

/** Current binding: the dedicated column first, then legacy resources-only bindings. */
export function sessionMemoryStoreId(session: any): string | null {
  const direct = typeof session?.memory_store_id === 'string' ? session.memory_store_id.trim() : '';
  if (direct) return direct;
  const resources = parseJson<any[]>(session?.resources, []);
  if (Array.isArray(resources)) {
    for (const r of resources) if (r?.type === 'memory_store' && typeof r.memory_store_id === 'string' && r.memory_store_id.trim()) return r.memory_store_id.trim();
  }
  return null;
}

/** When changing the single session binding, drop old memory_store resource references atomically. */
export function resourcesWithoutMemoryStores(raw: unknown): string | null {
  const resources = typeof raw === 'string' ? parseJson<any[]>(raw, []) : Array.isArray(raw) ? raw : [];
  if (!Array.isArray(resources)) return null;
  const next = resources.filter(r => r?.type !== 'memory_store');
  if (next.length === resources.length) return null;
  return JSON.stringify(next);
}