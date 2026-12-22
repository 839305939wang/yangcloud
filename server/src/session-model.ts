import type { ModelInfo } from './model-catalog.ts';

/** The session keeps its frozen Agent copy; an explicit operator choice may override only this session. */
export function sessionModelKey(baseModel: unknown, override: unknown): string {
  if (typeof override === 'string' && override.trim()) return override.trim();
  return typeof baseModel === 'string' ? baseModel.trim() : '';
}

export function sessionModelSource(override: unknown): 'session' | 'agent' {
  return typeof override === 'string' && override.trim() ? 'session' : 'agent';
}

/** Matches the Agent editor: only a confirmed, available chat model can answer a turn. */
export function usableChatModel(info: ModelInfo | undefined): boolean {
  return !!info && info.type === 'chat' && info.availability === 'available';
}
