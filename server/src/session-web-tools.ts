// Per-session opt-in for the two native web tools. This never edits the frozen Agent tool list.
export const SESSION_WEB_TOOL_NAMES = ['WebSearch', 'WebFetch'] as const;

export type SessionWebToolsResult = { ok: true; enabled: boolean } | { ok: false; code: 'invalid_web_tools_enabled'; message: string };

export function normalizeSessionWebTools(value: unknown): SessionWebToolsResult {
  if (typeof value !== 'boolean') return { ok: false, code: 'invalid_web_tools_enabled', message: 'web_tools_enabled 必须是布尔值 true 或 false。' };
  return { ok: true, enabled: value };
}

/** Add the missing native web tools without removing or reordering any existing capability. */
export function addSessionWebTools<T extends string>(agentTools: readonly T[], sessionEnabled: unknown): Array<T | (typeof SESSION_WEB_TOOL_NAMES)[number]> {
  if (sessionEnabled !== 1 && sessionEnabled !== true) return [...agentTools];
  const names: Array<T | (typeof SESSION_WEB_TOOL_NAMES)[number]> = [...agentTools];
  for (const name of SESSION_WEB_TOOL_NAMES) if (!names.includes(name)) names.push(name);
  return names;
}
