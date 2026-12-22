import { useCallback, useEffect, useState } from 'react';
import { readTranscriptView, writeTranscriptView, type TranscriptView } from './transcriptView';

/** Remembers the consumer's reading preference on this browser only. */
export function useTranscriptView() {
  const [view, setView] = useState<TranscriptView>(readTranscriptView);
  useEffect(() => { writeTranscriptView(view); }, [view]);
  const toggleConversationOnly = useCallback(() => setView(current => current === 'focused' ? 'full' : 'focused'), []);
  return { conversationOnly: view === 'focused', toggleConversationOnly };
}
