import type { ApiEvent } from '../../types';
import { normalizeWorkspaceFilePath } from '../../workspacePath';
import { isLeakedToolProtocol } from './finalAnswer';
import { textOf } from './sessionModel';

// Read-only projection of already-loaded canonical events. A link records a successful
// Write/Edit call, not proof that the file still exists or is an agent's complete output.
export type TurnFileLinks = { paths: string[]; total: number };
export type RecordedSessionFiles = { paths: string[]; total: number };
export const MAX_VISIBLE_TURN_FILES = 6;
export const MAX_VISIBLE_SESSION_FILES = 5;

// Session-side shortcut over loaded tool records; unlike answer links it does not reset at a
// user turn or hidden answer, so deliverables remain reachable after a later plain reply.
export function recordedSessionFiles(events: ApiEvent[], toolResults: Record<string, ApiEvent>, limit = MAX_VISIBLE_SESSION_FILES): RecordedSessionFiles {
  const touched = new Map<string, true>();
  for (const event of events) {
    if (event.type !== 'agent.tool_use' || (event.name !== 'Write' && event.name !== 'Edit')) continue;
    const result = toolResults[event.id];
    if (!result || result.is_error) continue;
    const input = event.input && typeof event.input === 'object' ? event.input : null;
    const path = normalizeWorkspaceFilePath(input?.file_path);
    if (!path) continue;
    touched.delete(path); touched.set(path, true);
  }
  const paths = Array.from(touched.keys());
  const requested = Number.isFinite(limit) ? Math.trunc(limit) : MAX_VISIBLE_SESSION_FILES;
  const visible = Math.max(1, Math.min(requested, MAX_VISIBLE_SESSION_FILES));
  return { paths: paths.slice(-visible).reverse(), total: paths.length };
}

export function turnFileLinksByAnswer(events: ApiEvent[], toolResults: Record<string, ApiEvent>): Map<string, TurnFileLinks> {
  const links = new Map<string, TurnFileLinks>();
  let touched = new Map<string, true>();
  for (const event of events) {
    if (event.type === 'user.message' || event.type === 'session.status_idle' || event.type === 'session.status_terminated') { touched = new Map(); continue; }
    if (event.type === 'agent.tool_use' && (event.name === 'Write' || event.name === 'Edit')) {
      const result = toolResults[event.id];
      if (!result || result.is_error) continue;
      const input = event.input && typeof event.input === 'object' ? event.input : null;
      const path = normalizeWorkspaceFilePath(input?.file_path);
      if (!path) continue;
      // Most recently touched distinct files first, while retaining an honest full count.
      touched.delete(path); touched.set(path, true);
      continue;
    }
    if (event.type === 'agent.message' && touched.size) {
      const text = textOf(event.content);
      if (text && !isLeakedToolProtocol(text)) {
        const paths = Array.from(touched.keys());
        links.set(event.id, { paths: paths.slice(-MAX_VISIBLE_TURN_FILES).reverse(), total: paths.length });
      }
    }
  }
  return links;
}
