import type { TimelineEntry } from './activityModel';

// Browser-local reading preference. The full transcript remains the default and canonical events
// are never rewritten: this only decides which presentational rows are mounted.
export type TranscriptView = 'full' | 'focused';
export const TRANSCRIPT_VIEW_STORAGE_KEY = 'yangcloud.transcript-view.v1';
const NORMAL_IDLE_STOPS = new Set(['end_turn', 'max_turns', 'max_tokens', 'tool_budget_reached']);
const FOCUS_VISIBLE_EVENTS = new Set(['user.message', 'agent.message', 'session.error', 'user.interrupt', 'session.status_terminated', 'session.status_rescheduled']);

export function parseTranscriptView(raw: string | null): TranscriptView {
  return raw === 'focused' ? 'focused' : 'full';
}

export function readTranscriptView(): TranscriptView {
  if (typeof window === 'undefined') return 'full';
  try { return parseTranscriptView(window.localStorage.getItem(TRANSCRIPT_VIEW_STORAGE_KEY)); }
  catch { return 'full'; }
}

export function writeTranscriptView(view: TranscriptView): void {
  try { window.localStorage.setItem(TRANSCRIPT_VIEW_STORAGE_KEY, view); }
  catch { /* Browsers may disable local storage; the view still works for this page. */ }
}

/** Focused view removes routine process noise but never hides failures, interruptions or abnormal stops. */
export function filterTranscriptTimeline(entries: TimelineEntry[], view: TranscriptView): TimelineEntry[] {
  if (view === 'full') return entries;
  return entries.filter(entry => {
    if (entry.kind === 'activity') return false;
    const event = entry.event;
    if (FOCUS_VISIBLE_EVENTS.has(event.type)) return true;
    if (event.type === 'session.status_idle') return !NORMAL_IDLE_STOPS.has(String(event.stop_reason?.type || ''));
    return false;
  });
}
