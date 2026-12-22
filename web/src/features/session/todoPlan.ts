import type { ApiEvent } from '../../types';

export type TodoStatus = 'pending' | 'in_progress' | 'completed';
export type TodoItem = { content: string; status: TodoStatus };
export type TodoPlan = { items: TodoItem[]; eventId: string; updatedAt?: string };
export type TodoStats = { total: number; done: number; active: number; pending: number; percent: number };

export const TODO_LIMITS = { maxItems: 20, maxContent: 200 } as const;

// Mirrors the Runtime validator so a malformed/rejected call can never become a visual plan.
export function parseTodoList(input: unknown): TodoItem[] | null {
  const raw = (input as { todos?: unknown } | null)?.todos;
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > TODO_LIMITS.maxItems) return null;
  const items: TodoItem[] = [];
  let active = 0;
  for (const value of raw) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const { content: rawContent, status } = value as { content?: unknown; status?: unknown };
    if (typeof rawContent !== 'string' || typeof status !== 'string') return null;
    const content = rawContent.trim();
    if (!content || content.length > TODO_LIMITS.maxContent) return null;
    if (status !== 'pending' && status !== 'in_progress' && status !== 'completed') return null;
    if (status === 'in_progress' && ++active > 1) return null;
    items.push({ content, status });
  }
  return items;
}

export function planStats(items: TodoItem[]): TodoStats {
  const done = items.filter(i => i.status === 'completed').length;
  const active = items.filter(i => i.status === 'in_progress').length;
  return { total: items.length, done, active, pending: items.length - done - active, percent: items.length ? Math.round(done / items.length * 100) : 0 };
}

// Derive the current plan from durable, already-loaded events. A failed call never replaces
// the previous valid plan. No new database table or scheduler is implied.
export function findTodoPlan(events: ApiEvent[], toolResults: Record<string, ApiEvent>): TodoPlan | null {
  for (let i = events.length - 1; i >= 0; i--) {
    const ev = events[i];
    if (ev.type !== 'agent.tool_use' || ev.name !== 'TodoWrite') continue;
    const result = toolResults[ev.id];
    if (result?.is_error) continue;
    const items = parseTodoList(ev.input);
    if (items) return { items, eventId: ev.id, updatedAt: ev.processed_at || ev.created_at };
  }
  return null;
}
