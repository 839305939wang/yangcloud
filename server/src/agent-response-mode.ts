/**
 * Per-agent answer posture stored in the existing metadata JSON. Missing or unknown
 * values preserve the original execution behavior. Only this reserved field changes
 * orchestration; unrelated metadata (for example template_id) is left untouched.
 */
export type AgentResponseMode = 'execute' | 'consult';

export function responseModeFromMetadata(metadata: unknown): AgentResponseMode {
  return !!metadata && typeof metadata === 'object' && !Array.isArray(metadata)
    && (metadata as Record<string, unknown>).response_mode === 'consult'
    ? 'consult' : 'execute';
}
