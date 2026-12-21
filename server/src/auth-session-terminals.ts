export type AuthSessionCloseReason = 'logout' | 'session_revoked' | 'password_changed' | 'workspace_switched';
type AuthTerminalCloser = (authIds: string[], reason: AuthSessionCloseReason) => Promise<number>;

/** Terminal ownership lives in terminal-service; this small registry lets auth revoke those live leases without an import cycle. */
let closer: AuthTerminalCloser | null = null;
export function registerAuthSessionTerminalCloser(fn: AuthTerminalCloser): void { closer = fn; }
export async function closeAuthSessionTerminals(ids: string[], reason: AuthSessionCloseReason): Promise<number> {
  const unique = Array.from(new Set(ids.filter(Boolean)));
  if (!unique.length || !closer) return 0;
  try { return await closer(unique, reason); }
  catch (error: unknown) { console.warn('[auth] terminal close warning:', String((error as any)?.message || error)); return 0; }
}
