// Workspace-shared bookmark metadata. Kept separate from the immutable answer and transcript.
export const BOOKMARK_NOTE_MAX_CHARS = 500;

/** Normalize exactly like the server before counting user-perceived characters. */
export function normalizeBookmarkNoteDraft(value: string): string {
  return value.replace(/\r\n?/g, '\n').replace(/\u0000/g, '').trim();
}

export function bookmarkNoteLength(value: string): number {
  return Array.from(normalizeBookmarkNoteDraft(value)).length;
}

export function bookmarkNoteTooLong(value: string): boolean {
  return bookmarkNoteLength(value) > BOOKMARK_NOTE_MAX_CHARS;
}
