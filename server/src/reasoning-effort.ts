import type { ModelInfo } from './model-catalog.ts';
import { parseJson } from './util.ts';

// Per-session reasoning effort override (v4.85). It is an advisory model request
// setting, not a permission or a hard token budget. Unsupported values are never sent.
export type ReasoningEffortSource = 'session' | 'agent' | 'default';
export type ReasoningEffortChoice = { value: string | null; source: ReasoningEffortSource };
export type ReasoningEffortResult = { ok: true; value: string | null } | { ok: false; code: string; message: string };

export function supportedReasoningEfforts(info: Partial<ModelInfo> | undefined): string[] {
  if (!Array.isArray(info?.effort)) return [];
  const out: string[] = [];
  for (const raw of info.effort as unknown[]) {
    if (typeof raw !== 'string') continue;
    const value = raw.trim();
    if (value && !out.includes(value)) out.push(value);
  }
  return out;
}

function invalidEffort(message: string): ReasoningEffortResult { return { ok: false, code: 'invalid_reasoning_effort', message }; }

/** Strict API input: a model-supported effort string sets an override; null restores the Agent setting. */
export function normalizeReasoningEffort(value: unknown, info: Partial<ModelInfo> | undefined): ReasoningEffortResult {
  if (value === null) return { ok: true, value: null };
  if (typeof value !== 'string') return invalidEffort('reasoning_effort 必须是当前模型支持的推理强度字符串，或 null（恢复智能体设置）。');
  const normalized = value.trim();
  const options = supportedReasoningEfforts(info);
  if (!normalized) return invalidEffort(options.length ? '请选择当前模型支持的推理强度：' + options.join('、') + '；或传 null 恢复智能体设置。' : '当前模型没有可调的推理强度档位；请传 null 恢复智能体设置。');
  if (!options.length) return invalidEffort('当前模型没有可调的推理强度档位；请传 null 恢复智能体设置。');
  if (!options.includes(normalized)) return invalidEffort('当前模型不支持这个推理强度。可选值：' + options.join('、') + '；请传 null 恢复智能体设置。');
  return { ok: true, value: normalized };
}

export function snapshotReasoningEffort(snapshot: any): string | null {
  if (!snapshot || typeof snapshot !== 'object') return null;
  const raw = snapshot.effort;
  return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
}

export function storedReasoningEffortOverride(session: any): string | null {
  const raw = session?.effort_override;
  return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
}

/** Resolve the turn setting from immutable Agent snapshot + nullable session override + current model capability. */
export function sessionReasoningEffort(session: any, info: Partial<ModelInfo> | undefined, snapshot?: any): ReasoningEffortChoice {
  const options = supportedReasoningEfforts(info);
  const override = storedReasoningEffortOverride(session);
  if (override && options.includes(override)) return { value: override, source: 'session' };
  const snap = snapshot !== undefined ? snapshot : parseJson(session?.agent_snapshot, null);
  const inherited = snapshotReasoningEffort(snap);
  if (inherited && options.includes(inherited)) return { value: inherited, source: 'agent' };
  return { value: null, source: 'default' };
}
