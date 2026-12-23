/** Literal deep-link parsing and user-facing location state for saved-answer links. */
export const ANSWER_JUMP_AUTO_PAGES = 8;
export const ANSWER_JUMP_HIGHLIGHT_MS = 3200;
export const ANSWER_JUMP_EVENT_ID = /^evt_[A-Za-z0-9_-]{1,120}$/;

export type AnswerJumpQuery = { kind: 'none' } | { kind: 'invalid' } | { kind: 'target'; eventId: string };

export type AnswerJumpState =
  | { status: 'idle' }
  | { status: 'locating'; pages: number }
  | { status: 'located'; eventId: string; highlight: boolean }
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

export function answerJumpMessage(state: AnswerJumpState): string {
  switch (state.status) {
    case 'locating': return state.pages > 0 ? '正在查找较早记录中的原回答… 已查找 ' + state.pages + ' 页记录' : '正在定位收藏的原回答…';
    case 'located': return '已定位到收藏的原回答。';
    case 'missing': return state.canContinue ? '已自动查找 ' + state.pages + ' 页较早记录，仍未找到这条原回答。可以继续向更早记录查找。' : '未能定位这条原回答。它可能不在当前保留的可读记录中。';
    case 'unreadable': return '这条链接指向的不是可读的收藏回答，无法定位。';
    case 'invalid': return '原回答定位参数无效，未执行跳转。';
    case 'error': return '较早记录加载失败，未能定位原回答。';
    default: return '';
  }
}
