// Browser-local reading comfort preference. It changes only answer typography in this console page.
// Canonical events, saved answers, copying and export never depend on this presentation value.
export type ReadingSize = 'standard' | 'large';
export const READING_SIZE_STORAGE_KEY = 'yangcloud.reading-size.v1';

export function parseReadingSize(raw: string | null): ReadingSize {
  return raw === 'large' ? 'large' : 'standard';
}

export function readReadingSize(): ReadingSize {
  if (typeof window === 'undefined') return 'standard';
  try { return parseReadingSize(window.localStorage.getItem(READING_SIZE_STORAGE_KEY)); }
  catch { return 'standard'; }
}

export function writeReadingSize(size: ReadingSize): void {
  if (typeof window === 'undefined') return;
  try { window.localStorage.setItem(READING_SIZE_STORAGE_KEY, size); }
  catch { /* Storage can be disabled or full; the choice still applies until this page unmounts. */ }
}
