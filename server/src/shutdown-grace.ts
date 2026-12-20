/**
 * Wait up to graceMs for already-running turns to finalize. Returns true when the grace
 * period expired with work outstanding, so callers can surface an actionable warning and
 * let the next boot reconcile the still-durable queued/running turn.
 */
export async function waitForTasksWithGrace(tasks: Iterable<Promise<unknown>>, graceMs: number, onExpired?: () => void): Promise<boolean> {
  const pending = [...tasks];
  if (!pending.length) return false;
  const bounded = Math.max(0, Math.min(300_000, Number.isFinite(graceMs) ? Math.floor(graceMs) : 0));
  if (!bounded) { onExpired?.(); return true; }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = await Promise.race([
    Promise.allSettled(pending).then(() => false),
    new Promise<boolean>(resolve => { timer = setTimeout(() => resolve(true), bounded); timer.unref?.(); }),
  ]);
  if (timer) clearTimeout(timer);
  if (expired) onExpired?.();
  return expired;
}
