// Type declarations for the sandbox runtime's pure helpers used by host-side tests.
export const REUSED_READONLY_PREFIX: string;
export function reusableToolCallKey(name: unknown, input: unknown): string;
export function toolEfficiencyGuidance(budget?: { mode?: string; closing?: boolean; toolCount?: number }): string;
export function webResearchGuidance(budget?: { mode?: string; closing?: boolean; webTools?: string[] }): string;
export function toolBudgetGuidance(budget?: { mode?: string; closing?: boolean; toolCount?: number; maxToolCalls?: number }): string;
