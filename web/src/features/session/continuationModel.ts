import type { ApiEvent } from '../../types';
import { textOf } from './sessionModel';
import { isLeakedToolProtocol } from './finalAnswer';

export type ContinuationOffer = { kind: 'steps' | 'length' };

// Only a terminal boundary of the latest turn counts. Unrelated session metadata may arrive
// after that boundary; a new running turn or user message means the offer is no longer current.
export function findContinuationOffer(events: ApiEvent[]): ContinuationOffer | null {
  let idle = -1;
  for (let i = events.length - 1; i >= 0; i--) if (events[i].type === 'session.status_idle') { idle = i; break; }
  if (idle < 0) return null;
  if (events.slice(idle + 1).some(ev => ev.type === 'session.status_running' || ev.type === 'user.message')) return null;
  const stopped = String(events[idle].stop_reason?.type || '');
  if (stopped !== 'max_turns' && stopped !== 'max_tokens') return null;
  let start = idle - 1;
  while (start >= 0 && events[start].type !== 'session.status_idle') start--;
  const answer = events.slice(start + 1, idle)
    .filter(ev => ev.type === 'agent.message')
    .map(ev => textOf(ev.content).trim())
    .filter(Boolean)
    .at(-1) || '';
  // Missing or serialized tool-protocol answers belong to AnswerRecovery instead.
  if (!answer || isLeakedToolProtocol(answer)) return null;
  return { kind: stopped === 'max_turns' ? 'steps' : 'length' };
}

// A continuation is an ordinary user message, so its wording must fit the boundary it follows.
// Step-limited turns need budget discipline; length-truncated turns need textual continuity.
const STEPS_PROMPT = '请接着上一轮的结果继续当前任务。先简要说明上次停下的原因和接下来要推进的具体部分，然后基于已有上下文和工具结果继续完成；不要从头重做已完成的部分。新回合仍有模型步骤上限，请优先完成真正未完成的部分，为最终答复留出步骤，不要为已经核验过的结果安排不必要的额外核验。若上面答复已经解决了请求，请直接说明没有必须继续的工作；若缺少关键信息，请说明需要什么，不要猜测或编造进展。';
const LENGTH_PROMPT = '请接着上一轮的回答继续写。先简要说明上轮因为输出长度达到上限而中止，再直接从停下的位置衔接未写完的部分，不要从头重复已经给出的内容。若回答其实已经完整，请直接说明没有必须续写的内容；若还需要补充关键依据、步骤或不确定性，请说明还缺什么，不要猜测或编造。';

export function continuationPrompt(kind: ContinuationOffer['kind']): string {
  return kind === 'length' ? LENGTH_PROMPT : STEPS_PROMPT;
}
