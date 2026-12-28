/** Literal deep-link parsing and user-facing location state for links to an exact readable message. */
export const ANSWER_JUMP_AUTO_PAGES = 8;
export const ANSWER_JUMP_HIGHLIGHT_MS = 3200;
export const ANSWER_JUMP_EVENT_ID = /^evt_[A-Za-z0-9_-]{1,120}$/;

export type AnswerJumpQuery = { kind: 'none' } | { kind: 'invalid' } | { kind: 'target'; eventId: string };
export type AnswerJumpRole = 'user' | 'assistant';

export type AnswerJumpState =
  | { status: 'idle' }
  | { status: 'locating'; pages: number }
  | { status: 'located'; eventId: string; highlight: boolean; role?: AnswerJumpRole }
  | { status: 'missing'; canContinue: boolean; pages: number }
  | { status: 'unreadable' }
  | { status: 'invalid' }
  | { status: 'error' };

/** Only the dedicated event parameter is consumed; unrelated query parameters stay untouched. */
export function parseAnswerJump(search: string): AnswerJumpQuery {
  const values = new URLSearchParams(search).getAll('event');
  if (values.length === 0) return { kind: 'none' };
  if (values.length !== 1) return { kind: 'invalid' };
  const raw = values[0];
  const eventId = raw.trim();
  if (eventId.length > 128 || !ANSWER_JUMP_EVENT_ID.test(eventId)) return { kind: 'invalid' };
  return { kind: 'target', eventId };
}

export function answerJumpHref(sessionId: string, eventId: string): string {
  return '/sessions/' + encodeURIComponent(sessionId) + '?event=' + encodeURIComponent(eventId);
}

/** A copied link is absolute in a browser; a missing or invalid origin falls back to the same-origin path. */
export function answerLinkUrl(origin: string | undefined, sessionId: string, eventId: string): string {
  const href = answerJumpHref(sessionId, eventId);
  if (!origin) return href;
  try {
    const url = new URL(href, origin);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : href;
  } catch { return href; }
}

export function answerJumpMessage(state: AnswerJumpState): string {
  switch (state.status) {
    case 'locating': return state.pages > 0 ? '正在查找较早记录中的消息… 已查找 ' + state.pages + ' 页记录' : '正在定位这条消息…';
    case 'located': return state.role === 'user' ? '已定位到这条提问。' : state.role === 'assistant' ? '已定位到这条回答。' : '已定位到这条消息。';
    case 'missing': return state.canContinue ? '已自动查找 ' + state.pages + ' 页较早记录，仍未找到这条消息。可以继续向更早记录查找。' : '未能定位这条消息。它可能不在当前保留的可读记录中。';
    case 'unreadable': return '这条链接指向的不是可读的提问或回答，无法定位。';
    case 'invalid': return '消息定位参数无效，未执行跳转。';
    case 'error': return '较早记录加载失败，未能定位这条消息。';
    default: return '';
  }
}
