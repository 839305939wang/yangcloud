// Presentation-only projection of a successful terminal AskUserQuestion tool call.
// Canonical tool events and raw inputs remain unchanged; inserting into the draft never sends.
import type { ApiEvent, Session } from '../../types';

export const CLARIFICATION_MAX_QUESTIONS = 4;
export const CLARIFICATION_MAX_OPTIONS = 6;
export const CLARIFICATION_QUESTION_CHARS = 500;
export const CLARIFICATION_HEADER_CHARS = 40;
export const CLARIFICATION_LABEL_CHARS = 120;
export const CLARIFICATION_DESCRIPTION_CHARS = 500;

export type ClarificationOption = { label: string; description?: string };
export type ClarificationQuestion = { question: string; header?: string; multiSelect: boolean; options: ClarificationOption[] };
export type PendingClarification = { toolUseId: string; resultId: string; questions: ClarificationQuestion[] };
export type ClarificationAnswer = { selected: number[]; other: string };

function askText(value: unknown): string { return typeof value === 'string' ? value.replace(/\u0000/g, '').replace(/\r\n?/g, '\n').trim() : ''; }
function within(text: string, max: number): boolean { return Array.from(text).length <= max; }

/** Defensive validation of the model-provided input. Invalid cards are never rendered. */
export function normalizeClarificationQuestions(input: unknown): ClarificationQuestion[] | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const raw = (input as any).questions;
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > CLARIFICATION_MAX_QUESTIONS) return null;
  const questions: ClarificationQuestion[] = [];
  for (const q of raw) {
    if (!q || typeof q !== 'object' || Array.isArray(q)) return null;
    const question = askText(q.question);
    if (!question || !within(question, CLARIFICATION_QUESTION_CHARS)) return null;
    if (q.header !== undefined && q.header !== null && typeof q.header !== 'string') return null;
    const header = q.header === undefined || q.header === null ? '' : askText(q.header);
    if (!within(header, CLARIFICATION_HEADER_CHARS)) return null;
    if (q.multiSelect !== undefined && q.multiSelect !== null && typeof q.multiSelect !== 'boolean') return null;
    if (!Array.isArray(q.options) || q.options.length < 2 || q.options.length > CLARIFICATION_MAX_OPTIONS) return null;
    const options: ClarificationOption[] = []; const labels = new Set<string>();
    for (const o of q.options) {
      if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
      const label = askText(o.label);
      if (!label || !within(label, CLARIFICATION_LABEL_CHARS)) return null;
      const key = label.normalize('NFKC').toLowerCase(); if (labels.has(key)) return null; labels.add(key);
      if (o.description !== undefined && o.description !== null && typeof o.description !== 'string') return null;
      const description = o.description === undefined || o.description === null ? '' : askText(o.description);
      if (!within(description, CLARIFICATION_DESCRIPTION_CHARS)) return null;
      options.push({ label, ...(description ? { description } : {}) });
    }
    questions.push({ question, ...(header ? { header } : {}), multiSelect: q.multiSelect === true, options });
  }
  return questions;
}

/** Show a pending card only for an idle requires_action turn with its successful recorded tool call. */
export function pendingClarification(session: Session | null | undefined, events: ApiEvent[], toolResults: Record<string, ApiEvent>): PendingClarification | null {
  if (!session || session.status !== 'idle' || session.stop_reason?.type !== 'requires_action') return null;
  for (let i = events.length - 1; i >= 0; i--) {
    const ev = events[i]; if (ev.type !== 'agent.tool_use' || ev.name !== 'AskUserQuestion') continue;
    const result = toolResults[ev.id];
    if (!result || result.type !== 'agent.tool_result' || result.is_error || result.tool_use_id !== ev.id) continue;
    const questions = normalizeClarificationQuestions(ev.input);
    return questions ? { toolUseId: ev.id, resultId: result.id, questions } : null;
  }
  return null;
}

/** Turn the user's explicit local choices into a normal follow-up draft. It is never sent automatically. */
export function buildClarificationDraft(questions: ClarificationQuestion[], answers: Record<number, ClarificationAnswer>): string {
  const lines = ['关于刚才的问题，我的回答如下：'];
  questions.forEach((q, index) => {
    const answer = answers[index] || { selected: [], other: '' };
    const seen = new Set<number>();
    const chosen = answer.selected.filter(i => Number.isInteger(i) && i >= 0 && i < q.options.length && !seen.has(i) && !!seen.add(i)).map(i => q.options[i].label);
    const other = askText(answer.other);
    lines.push('', (index + 1) + '. ' + (q.header ? '[' + q.header + '] ' : '') + q.question);
    if (chosen.length) lines.push('我的选择：' + chosen.join('、'));
    if (other) lines.push('我的补充：' + other);
  });
  return lines.join('\n');
}

export function clarificationHasAnswer(answers: Record<number, ClarificationAnswer>, index: number): boolean {
  const a = answers[index]; return !!a && (a.selected.length > 0 || askText(a.other).length > 0);
}
