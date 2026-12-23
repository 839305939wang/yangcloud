export type SessionPinCopy = { pinned: boolean; buttonLabel: string; actionLabel: string; title: string; toggleSuccess: string };

/**
 * Shared labels and truthful effects for explicit workspace-session pinning.
 * toggleSuccess describes the result of activating buttonLabel:
 * it applies to toggling FROM this state, not to a newly rendered destination state.
 */
export function sessionPinCopy(pinnedAt: string | null | undefined): SessionPinCopy {
  const pinned = typeof pinnedAt === 'string' && pinnedAt.length > 0;
  return pinned
    ? { pinned, buttonLabel: '取消置顶', actionLabel: '取消置顶会话', title: '已置顶。取消后，会话会按最近更新时间回到列表中。', toggleSuccess: '已取消置顶' }
    : { pinned, buttonLabel: '置顶', actionLabel: '置顶会话', title: '置顶到会话列表前面，不改变聊天记录或最近更新时间。', toggleSuccess: '会话已置顶' };
}
