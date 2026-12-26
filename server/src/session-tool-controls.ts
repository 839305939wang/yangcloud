// Per-session switches for the six Agent-snapshot core tools that are safe to omit (v4.83).
// This is a convenience policy, not a security boundary: Bash, Write and friends can still
// perform related work when another of them remains available. It never edits the frozen Agent.
export const SESSION_CONTROLLABLE_TOOL_NAMES = ['Bash', 'Read', 'Write', 'Edit', 'Glob', 'Grep'] as const;
export type SessionControllableToolName = (typeof SESSION_CONTROLLABLE_TOOL_NAMES)[number];

export type SessionDisabledToolsResult =
  | { ok: true; tools: SessionControllableToolName[] }
  | { ok: false; code: 'invalid_disabled_tools'; message: string };

/** Strict API input: an array of distinct supported names; [] restores all Agent-enabled tools. */
export function normalizeSessionDisabledTools(value: unknown): SessionDisabledToolsResult {
  if (!Array.isArray(value)) return { ok: false, code: 'invalid_disabled_tools', message: 'disabled_tools 必须是工具名数组，例如 ["Bash"]；传 [] 可恢复全部基础工具。' };
  const requested = new Set<string>();
  for (const item of value) {
    if (typeof item !== 'string' || !SESSION_CONTROLLABLE_TOOL_NAMES.includes(item as SessionControllableToolName)) {
      return { ok: false, code: 'invalid_disabled_tools', message: 'disabled_tools 只能包含 Bash、Read、Write、Edit、Glob 或 Grep，每个工具名只能出现一次。' };
    }
    if (requested.has(item)) return { ok: false, code: 'invalid_disabled_tools', message: 'disabled_tools 中同一个工具名只能出现一次。' };
    requested.add(item);
  }
  // Store in a canonical order so a reordered duplicate request is idempotent.
  return { ok: true, tools: SESSION_CONTROLLABLE_TOOL_NAMES.filter(name => requested.has(name)) as SessionControllableToolName[] };
}

/** Read the persisted allow-list cell defensively: unknown values never disable a tool. */
export function sessionDisabledTools(session: unknown): SessionControllableToolName[] {
  let raw: any = session && typeof session === 'object' ? (session as any).disabled_tools : null;
  if (typeof raw === 'string') { try { raw = JSON.parse(raw); } catch { return []; } }
  if (!Array.isArray(raw)) return [];
  const values = new Set(raw.filter((n: unknown): n is string => typeof n === 'string'));
  return SESSION_CONTROLLABLE_TOOL_NAMES.filter(name => values.has(name));
}

/** Filter the already-combined (Agent snapshot + session web opt-in) core tool names. */
export function applySessionDisabledTools<T extends string>(names: readonly T[], session: unknown): T[] {
  const disabled = new Set<string>(sessionDisabledTools(session));
  return names.filter(name => !disabled.has(name));
}
