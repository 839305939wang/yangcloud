/** Decide once whether a newly supplied starter task should be brought into view. */
export type StarterRevealState = {
  starterPrompt: string;
  restoredDraft: boolean;
  loading: boolean;
  loadError: string;
  sessionStatus: string | null;
  archived: boolean;
};

/** Only a fresh, editable session with a starter task that was actually used needs this initial reveal. */
export function shouldRevealStarterPrompt(state: StarterRevealState): boolean {
  if (!state.starterPrompt.trim() || state.restoredDraft) return false;
  if (state.loading || state.loadError || state.sessionStatus === null) return false;
  if (state.archived || state.sessionStatus === 'terminated') return false;
  return true;
}

/** A prefilled task is its own acknowledgement; a floating toast would cover the composer we just revealed. */
export function shouldToastAfterStarterCreation(starterPrompt: string): boolean {
  return starterPrompt.trim().length === 0;
}
