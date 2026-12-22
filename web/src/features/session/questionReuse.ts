/** Presentation-only helpers for reusing a past question as an unsent composer draft. */
export type QuestionReuseConflict = { question: string; currentText: string; imageNames: string[] };

/** Null means the question can be loaded (or focused) without discarding another local draft. */
export function questionReuseConflict(current: { text: string; imageNames: string[] }, question: string): QuestionReuseConflict | null {
  if (!question.trim()) return null;
  if (current.text === question) return null;
  if (!current.text.length && current.imageNames.length === 0) return null;
  return { question, currentText: current.text, imageNames: current.imageNames.slice() };
}

export function questionCharacterCount(value: string): number { return Array.from(value).length; }

/** Short one-paragraph preview for the overwrite confirmation; never changes the stored draft. */
export function questionReuseExcerpt(value: string, max = 140): string {
  const compact = value.replace(/\s+/g, ' ').trim();
  const chars = Array.from(compact);
  const limit = Math.max(1, Math.floor(max));
  return chars.length > limit ? chars.slice(0, Math.max(0, limit - 1)).join('') + '…' : compact;
}
