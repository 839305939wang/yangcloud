import { useCallback, useEffect, useRef, useState } from 'react';
import {
  completionReminderTitle, readCompletionReminder, wasCancelledTurn, writeCompletionReminder,
} from './completionReminder';

type CompletionReminderOptions = { sessionId: string; title: string; status: string; busy: boolean; stopReason: unknown };

/**
 * Arms only for a turn this page actually observes. An already-idle session never
 * replays an old completion, and an explicit Stop does not produce a reminder.
 * The ended cue lives only for this mounted session; closing or reloading clears it.
 */
export function useCompletionReminder({ sessionId, title, status, busy, stopReason }: CompletionReminderOptions) {
  const [enabled, setEnabled] = useState(readCompletionReminder);
  const [finished, setFinished] = useState(false);
  const armedRef = useRef(false);
  const lastIdRef = useRef(sessionId);
  useEffect(() => { writeCompletionReminder(enabled); }, [enabled]);
  useEffect(() => {
    if (lastIdRef.current !== sessionId) { lastIdRef.current = sessionId; armedRef.current = false; setFinished(false); }
  }, [sessionId]);
  useEffect(() => {
    if (!enabled) { armedRef.current = false; setFinished(false); return; }
    if (busy) { armedRef.current = true; setFinished(false); return; }
    if (status === 'idle' && armedRef.current) {
      armedRef.current = false;
      if (!wasCancelledTurn(stopReason)) setFinished(true);
    }
  }, [enabled, busy, status, stopReason]);
  useEffect(() => {
    document.title = title ? completionReminderTitle(title, { enabled, busy, finished }) : 'YangCloud · Cloud Agents';
    return () => { document.title = 'YangCloud · Cloud Agents'; };
  }, [title, enabled, busy, finished]);
  const toggleCompletionReminder = useCallback(() => setEnabled(value => !value), []);
  const dismissCompletionReminder = useCallback(() => setFinished(false), []);
  return { completionReminderEnabled: enabled, completionReminderFinished: finished, toggleCompletionReminder, dismissCompletionReminder };
}
