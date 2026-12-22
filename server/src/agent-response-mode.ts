/**
 * Per-agent answer posture stored in the existing metadata JSON. Missing or unknown
 * values preserve the original execution behavior. Only this reserved field changes
 * orchestration; unrelated metadata (for example template_id) is left untouched.
 */
export type AgentResponseMode = 'execute' | 'consult' | 'direct';

export function responseModeFromMetadata(metadata: unknown): AgentResponseMode {
  const mode = !!metadata && typeof metadata === 'object' && !Array.isArray(metadata)
    ? (metadata as Record<string, unknown>).response_mode : undefined;
  return mode === 'consult' || mode === 'direct' ? mode : 'execute';
}

/** A session override is deliberately optional: null or unknown values follow the Agent snapshot. */
export function responseModeOverride(value: unknown): AgentResponseMode | null {
  return value === 'consult' || value === 'execute' || value === 'direct' ? value : null;
}

/** Effective posture for the next turn. A per-session choice never rewrites Agent metadata. */
export function effectiveResponseMode(agentMetadata: unknown, sessionOverride: unknown): AgentResponseMode {
  return responseModeOverride(sessionOverride) ?? responseModeFromMetadata(agentMetadata);
}
