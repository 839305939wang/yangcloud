/** Answer posture for a consultation agent, stored in existing Agent metadata. */
export type AgentResponseMode = 'execute' | 'consult' | 'direct';

/** Missing or unrecognized values keep the original execution behavior. */
export function responseModeFromMetadata(metadata: unknown): AgentResponseMode {
  const mode = !!metadata && typeof metadata === 'object' && !Array.isArray(metadata)
    ? (metadata as Record<string, unknown>).response_mode : undefined;
  return mode === 'consult' || mode === 'direct' ? mode : 'execute';
}

/** Keep every unrelated metadata key (template id, future settings) when saving the mode. */
export function metadataForResponseMode(metadata: unknown, mode: AgentResponseMode): Record<string, unknown> {
  const base = metadata && typeof metadata === 'object' && !Array.isArray(metadata) ? metadata as Record<string, unknown> : {};
  return { ...base, response_mode: mode };
}
