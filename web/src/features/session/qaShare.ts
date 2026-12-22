import type { ApiEvent } from '../../types';
import { answerPlainText } from './answerPlainText';
import { isLeakedToolProtocol } from './finalAnswer';
import { textOf, userMessageParts } from './sessionModel';

/** A loaded question paired with the latest readable canonical answer that followed it. */
export type QaSharePair = { questionText: string; imageCount: number; answerMarkdown: string };

/** Only loaded canonical text is paired. Tool output, thinking, drafts and unreadable answers are excluded. */
export function qaSharePairsByQuestion(events: readonly ApiEvent[]): Map<string, QaSharePair> {
  const pairs = new Map<string, QaSharePair>();
  let current: { id: string; questionText: string; imageCount: number } | null = null;
  for (const ev of events) {
    if (ev.type === 'user.message') {
      const { text, images } = userMessageParts(ev.content);
      if (text.trim() || images.length > 0) current = { id: ev.id, questionText: text, imageCount: images.length };
      continue;
    }
    if (ev.type !== 'agent.message' || !current) continue;
    const answerMarkdown = textOf(ev.content);
    if (!answerMarkdown.trim() || isLeakedToolProtocol(answerMarkdown)) continue;
    pairs.set(current.id, { questionText: current.questionText, imageCount: current.imageCount, answerMarkdown });
  }
  return pairs;
}

/** Format one exchange as directly pasteable text; image binaries and process details are never copied. */
export function renderQaShareText(pair: QaSharePair): string {
  const answer = answerPlainText(pair.answerMarkdown);
  if (!answer) return '';
  const question = pair.questionText.replace(/\r\n?/g, '\n').trim();
  const imageNote = pair.imageCount > 0 ? '（随提问附有 ' + pair.imageCount + ' 张图片；纯文本未包含图片。）' : '';
  const questionBlock = [question || (pair.imageCount > 0 ? '（此提问只有图片）' : ''), imageNote].filter(Boolean).join('\n');
  if (!questionBlock) return '';
  return '问：\n' + questionBlock + '\n\n答：\n' + answer;
}