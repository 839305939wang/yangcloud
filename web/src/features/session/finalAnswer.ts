import type { ApiEvent } from '../../types';
import { textOf } from './sessionModel';

// Mirrors the Runtime's answer-integrity detector. These shapes are serialized tool protocol,
// not an answer. Ordinary prose/code that merely mentions a tag name is not enough.
const DSML_TOOL_PROTOCOL = /<\s*[|\uFF5C]+\s*DSML\s*[|\uFF5C]+\s*(?:tool_calls?|calls|invoke|parameter|function_calls?|tool_call)\b/i;
const XML_TOOL_PROTOCOL_OPEN = /^<\s*(?:tool_calls?|function_calls?|invoke)\b/i;
const XML_TOOL_PROTOCOL_BODY = /<\s*(?:invoke|parameter|function_call|tool_call)\b/i;
const XML_TOOL_PROTOCOL_CLOSE = /<\s*\/\s*(?:tool_calls?|function_calls?|invoke|parameter)\s*>/i;

export function isLeakedToolProtocol(value: unknown): boolean {
  // Recognition tolerates compatibility-width brackets/bars emitted by real models. The raw
  // message stays in the append-only record; only the projection and checks use the normalized copy.
  const text = String(value ?? '').replace(/^\uFEFF/, '').normalize('NFKC').trim();
  if (!text) return false;
  if (DSML_TOOL_PROTOCOL.test(text)) return true;
  return XML_TOOL_PROTOCOL_OPEN.test(text) && XML_TOOL_PROTOCOL_BODY.test(text) && XML_TOOL_PROTOCOL_CLOSE.test(text);
}

export type AnswerRecovery = {
  kind: 'leaked' | 'missing';
  modelCalls: number;
  toolCalls: number;
  /** Set when the loaded event window starts inside this turn and older pages remain unloaded. */
  countsPartial?: true;
};

// Only a completed latest turn can need recovery. A newer running turn, a cancelled turn, or a
// normal answer (including a complete answer at the tool-call limit) does not. Work from the latest
// idle boundary backwards so a long turn whose first page is not loaded is still recognised.
export function findAnswerRecovery(events: ApiEvent[], olderEventsUnloaded = false): AnswerRecovery | null {
  let idle = -1;
  for (let i = events.length - 1; i >= 0; i--) if (events[i].type === 'session.status_idle') { idle = i; break; }
  if (idle < 0) return null;
  if (events.slice(idle + 1).some(ev => ev.type === 'session.status_running' || ev.type === 'user.message')) return null;
  let start = idle - 1;
  while (start >= 0 && events[start].type !== 'session.status_idle') start--;
  const segment = events.slice(start + 1, idle);
  const stopped = String(events[idle].stop_reason?.type || '');
  let kind: AnswerRecovery['kind'] | null = null;
  if (stopped === 'max_turns') {
    const answer = segment.filter(ev => ev.type === 'agent.message').map(ev => textOf(ev.content).trim()).filter(Boolean).at(-1) || '';
    if (!answer) kind = 'missing';
    else if (isLeakedToolProtocol(answer)) kind = 'leaked';
    else return null;
  } else if (stopped === 'error') {
    const failure = segment.filter(ev => ev.type === 'session.error').at(-1);
    const type = String(failure?.error?.type || '');
    if (type === 'malformed_final_answer') kind = 'leaked';
    else if (type === 'empty_final_answer') kind = 'missing';
    else return null;
  } else return null;
  const recovery: AnswerRecovery = {
    kind,
    modelCalls: segment.filter(ev => ev.type === 'span.model_request_start').length,
    toolCalls: segment.filter(ev => ev.type === 'agent.tool_use').length,
  };
  // Without a preceding idle boundary, the newest window may start mid-turn. Counts are then
  // lower bounds, not the whole turn. Once an older page reaches the boundary, they are exact.
  if (start < 0 && olderEventsUnloaded) recovery.countsPartial = true;
  return recovery;
}

export const ANSWER_RECOVERY_PROMPT = '请只根据上面这一轮已经获得的工具结果和对话信息，用一次答复整理已有结论。本轮不会提供工具，也不会执行任何新的操作；不要声称已经重新检查或补充了尚未完成的工作。先说明已确认的结论和依据，未完成或未确认的内容如实标注。如果还缺少关键信息，请明确告诉用户需要发送下一条追问继续调查；只输出面向用户的自然语言答复，不要输出工具调用格式。';

// Rescheduling is a transient lifecycle state, not a permanent result divider. After a recovery,
// an old “正在重新调度” label must disappear rather than sit above the final answer. Only the
// reschedule event with no later running/idle/terminated boundary is active, and only while the
// session itself reports the rescheduling state.
export function findActiveReschedule(events: ApiEvent[], status: string | undefined): string | null {
  if (status !== 'rescheduling') return null;
  for (let i = events.length - 1; i >= 0; i--) {
    const type = events[i].type;
    if (type === 'session.status_rescheduled') return events[i].id;
    if (type === 'session.status_running' || type === 'session.status_idle' || type === 'session.status_terminated' || type === 'user.message') return null;
  }
  return null;
}
