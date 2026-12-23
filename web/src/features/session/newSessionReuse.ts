import type { Boot, Session } from '../../types';
import { questionReuseExcerpt } from './questionReuse';

/** The preview is bounded; the full original question remains the value passed to the new session. */
export const NEW_SESSION_QUESTION_PREVIEW_CHARS = 180;

export type NewSessionPreset = { agent?: string | null; environment?: string | null; memory?: string | null };
export type NewSessionInitialSelection = { agentId: string; envId: string; memoryId: string };

type NewSessionBootLike = Pick<Boot, 'agents' | 'environments' | 'memory_stores'>;

/** Prefer still-usable source settings, otherwise use the same visible defaults as an ordinary new session. */
export function newSessionInitialSelection(boot: NewSessionBootLike, preset: NewSessionPreset = {}): NewSessionInitialSelection {
  const agents = boot.agents.filter(a => !a.archived_at);
  const envs = boot.environments.filter(e => !e.archived_at);
  return {
    agentId: preset.agent && agents.some(a => a.id === preset.agent) ? preset.agent : (agents[0]?.id || ''),
    envId: preset.environment && envs.some(e => e.id === preset.environment) ? preset.environment : (envs.find(e => e.is_default)?.id || envs[0]?.id || ''),
    memoryId: preset.memory && boot.memory_stores.some(m => m.id === preset.memory) ? preset.memory : '',
  };
}

export type NewSessionReuseSession = Pick<Session, 'agent' | 'environment_id' | 'memory_store_id' | 'title'>;
export type NewSessionReuseState = { starterPrompt: string; starterFromQuestion: true; starterOriginTitle?: string };
export type NewSessionReuseNavigation = { to: string; state: NewSessionReuseState };

/** Navigate to the existing creation flow; nothing is created until the operator confirms there. */
export function newSessionReuseNavigation(session: NewSessionReuseSession, question: string): NewSessionReuseNavigation | null {
  const starterPrompt = question.trim();
  if (!starterPrompt) return null;
  const params = new URLSearchParams({ new: '1' });
  const agentId = typeof session.agent?.id === 'string' ? session.agent.id : '';
  if (agentId) params.set('agent', agentId);
  if (session.environment_id) params.set('environment', session.environment_id);
  if (session.memory_store_id) params.set('memory', session.memory_store_id);
  const originTitle = typeof session.title === 'string' ? session.title.trim() : '';
  return { to: '/sessions?' + params.toString(), state: { starterPrompt, starterFromQuestion: true, ...(originTitle ? { starterOriginTitle: originTitle } : {}) } };
}

export function newSessionQuestionPreview(value: string, max = NEW_SESSION_QUESTION_PREVIEW_CHARS): string {
  return questionReuseExcerpt(value, max);
}

export function newSessionQuestionCharacterCount(value: string): number { return Array.from(value).length; }
