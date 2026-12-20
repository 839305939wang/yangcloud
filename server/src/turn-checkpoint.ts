/**
 * Pure recovery planning for one turn's persisted chat suffix.
 * Only fully persisted assistant-tool rounds form a checkpoint. A trailing partial
 * round or final assistant message is discarded so the Runtime can safely continue
 * from the last completed round without replaying earlier tool side effects.
 */
export type TurnRecoveryPlan = { keepIds: number[]; discardIds: number[]; completedSteps: number };

export function planTurnRecovery(rows: any[]): TurnRecoveryPlan {
  let boundary = 0; let completedSteps = 0; let i = 0;
  while (i < rows.length) {
    const r = rows[i];
    if (r?.role !== 'assistant') break;
    let calls: any;
    try { calls = JSON.parse(r.tool_calls || 'null'); } catch { break; }
    if (!Array.isArray(calls) || calls.length === 0) break;
    if (!calls.every(c => c && typeof c.id === 'string' && c.id && typeof c.function?.name === 'string' && c.function.name)) break;
    const pending = new Set(calls.map(c => c.id));
    if (pending.size !== calls.length) break;
    const seen = new Set<string>(); let j = i + 1;
    while (j < rows.length && rows[j]?.role === 'tool') {
      const id = String(rows[j].tool_call_id || '');
      if (!pending.has(id) || seen.has(id)) break;
      seen.add(id); j++;
    }
    if (seen.size !== pending.size) break;
    i = j; boundary = i; completedSteps++;
  }
  return {
    keepIds: rows.slice(0, boundary).map(r => Number(r.id)),
    discardIds: rows.slice(boundary).map(r => Number(r.id)),
    completedSteps,
  };
}
