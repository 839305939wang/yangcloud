/** A removed or inaccessible session is a terminal sync state, not a transient outage. */
export const SESSION_GONE_MESSAGE = '这个会话已不存在或已被删除，已停止实时更新。';

/** Match only the API's concrete session-404 envelope, never network or unrelated failures. */
export function sessionGoneMessage(error: unknown): string | null {
  const cause = error as { status?: unknown; type?: unknown } | null | undefined;
  return cause && cause.status === 404 && cause.type === 'not_found_error' ? SESSION_GONE_MESSAGE : null;
}
