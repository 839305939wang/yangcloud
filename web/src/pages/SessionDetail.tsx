import { lazy, Suspense, useEffect } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import { LoadingBlock, PageHeader } from '../components';
import { useSessionController } from '../features/session/useSessionController';
import type { DraftStatus } from '../features/session/useSessionDraft';
import SessionHeader from '../features/session/SessionHeader';
import ChatTimeline from '../features/session/ChatTimeline';
import AnswerJumpNotice from '../features/session/AnswerJumpNotice';
import CompletionReminderNotice from '../features/session/CompletionReminderNotice';
import ChatComposer from '../features/session/ChatComposer';
import AnswerRecovery from '../features/session/AnswerRecovery';
import ContinuationOffer from '../features/session/ContinuationOffer';
import { ANSWER_RECOVERY_PROMPT } from '../features/session/finalAnswer';
import { continuationPrompt } from '../features/session/continuationModel';
import { answerRecoveryStepAdvice } from '../features/session/stepLimitModel';
import { answerRecoveryToolBudgetAdvice } from '../features/session/toolBudgetModel';
import SessionAside from '../features/session/SessionAside';
import SessionDialogs from '../features/session/SessionDialogs';
import SessionBudgetDialog from '../features/session/SessionBudgetDialog';
import SessionModelDialog from '../features/session/SessionModelDialog';
import SessionContextCheckpointDialog from '../features/session/SessionContextCheckpointDialog';
import SessionContextResetDialog from '../features/session/SessionContextResetDialog';
import SessionStepLimitDialog from '../features/session/SessionStepLimitDialog';
import SessionToolBudgetDialog from '../features/session/SessionToolBudgetDialog';
import SessionEffortDialog from '../features/session/SessionEffortDialog';
import SessionToolsDialog from '../features/session/SessionToolsDialog';
import SessionInstructionsDialog from '../features/session/SessionInstructionsDialog';
import SessionMemoryDialog from '../features/session/SessionMemoryDialog';
import { sessionSettingBlockedReasons } from '../features/session/sessionSettingHints';
import SessionOutlineDialog from '../features/session/SessionOutlineDialog';
import SessionFindDialog from '../features/session/SessionFindDialog';
import QuestionReuseDialog from '../features/session/QuestionReuseDialog';
import NewSessionReuseDialog from '../features/session/NewSessionReuseDialog';
import AnswerQuotePicker from '../features/session/AnswerQuotePicker';
import SessionChatToolbar from '../features/session/SessionChatToolbar';
import { sessionQueuedFollowups } from '../features/session/queuedFollowup';
import { useSessionTerminal } from '../features/session/useSessionTerminal';
import { TodoCompact } from '../features/session/TodoProgress';
import { pendingToolApproval } from '../features/session/toolApprovalModel';
// xterm and its addons are only downloaded when the operator opens a terminal.
const TerminalPanel = lazy(() => import('../features/session/TerminalPanel'));

export default function SessionDetailPage() {
  const { id = '' } = useParams();
  const location = useLocation();
  const starterPrompt = typeof (location.state as any)?.starterPrompt === 'string' ? (location.state as any).starterPrompt as string : '';
  // Remount on id change so viewer text, stream projection, images, and terminal leases never leak between sessions.
  return <SessionDetailSession key={id} id={id} starterPrompt={starterPrompt} />;
}

function SessionDetailSession({ id, starterPrompt }: { id: string; starterPrompt: string }) {
  const location = useLocation();
  const navigate = useNavigate();
  const c = useSessionController(id, starterPrompt);
  const terminal = useSessionTerminal(id, c.session);
  // One-shot navigation state seeds the composer once; it is never auto-sent.
  useEffect(() => { if (starterPrompt) navigate(location.pathname, { replace: true, state: null }); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (c.loading) return <div className="page"><LoadingBlock label="正在加载会话…" /></div>;
  if (c.loadError || !c.session) return (
    <div className="page">
      <PageHeader eyebrow="CONVERSATION" title="无法打开这个会话" />
      <div className="notice notice-error" role="alert"><AlertCircle size={16} /><span>{c.loadError || '找不到这个会话。'}</span><Link to={c.returnTo} className="session-load-error-link">返回会话列表</Link></div>
    </div>
  );

  const session = c.session;
  const busy = session.status === 'running' || session.status === 'rescheduling';
  const cannotSend = !!session.archived_at || session.status === 'terminated';
  const settingState = { busy, sending: c.sending, archived: !!session.archived_at, terminated: session.status === 'terminated' };
  const { budget: budgetBlockedReason, model: modelBlockedReason, checkpoint: checkpointBlockedReason, tools: toolsBlockedReason, instructions: instructionBlockedReason, stepLimit: stepLimitBlockedReason, toolBudget: toolBudgetBlockedReason, reasoningEffort: effortBlockedReason, memory: memoryBlockedReason, confirmation: confirmBlockedReason } = sessionSettingBlockedReasons({ ...settingState, terminalOpen: terminal.terminalOpen });
  const continuation = c.continuationOffer;
  const recovery = c.answerRecovery;
  const recoveryAdvice = answerRecoveryStepAdvice({ stage: recovery?.stage, responseMode: session.response_mode, failedMaxSteps: recovery?.maxSteps, currentMaxSteps: session.max_steps ?? session.default_max_steps });
  const recoveryToolBudgetAdvice = answerRecoveryToolBudgetAdvice({ stage: recovery?.stage, responseMode: session.response_mode, failedMaxToolCalls: recovery?.maxToolCalls, currentMaxToolCalls: session.max_tool_calls ?? session.default_max_tool_calls });
  const waitingForApproval = !!pendingToolApproval(session, c.events);

  return (
    <div className="page session-page">
      <SessionHeader session={session} connection={c.connection} onCopyTranscript={c.copyTranscript} onOpenExport={c.openExport} onOpenRename={c.openRename} onOpenArchive={() => c.setArchiveOpen(true)} onRestore={() => void c.restoreSession()} restoring={c.restoring} terminalAvailable={terminal.terminalAvailable} terminalHint={terminal.terminalHint} onOpenTerminal={terminal.openTerminal} onOpenModel={() => c.setModelPickerOpen(true)} modelEditable={!busy && !c.sending && !cannotSend && !c.modelSaving} modelHint={modelBlockedReason} onTogglePin={() => void c.togglePin()} pinning={c.pinning} pinError={c.pinError} backTo={c.returnTo} backLabel={c.returnTo === '/sessions' ? '全部会话' : '返回筛选结果'} />
      {/* Sticky completion notice sits above the grid so it cannot shrink the transcript or collide with its floating follow control. */}
      <CompletionReminderNotice visible={c.completionReminderFinished} stopReason={session.stop_reason} onView={c.viewCompletionResult} onDismiss={c.dismissCompletionReminder} />
      <div className="session-layout">
        <section className={'session-main card' + (waitingForApproval ? ' is-awaiting-approval' : '') + (!waitingForApproval && sessionQueuedFollowups(session).length > 0 ? ' has-composer-queue' : '') + (recovery && !busy && !cannotSend ? ' has-answer-recovery' : '') + (c.answerJump.state.status !== 'idle' ? ' has-answer-jump' : '')}>
          <SessionChatToolbar busy={busy} status={session.status} hasMore={c.hasMore} events={c.events} outlineCount={c.outline.entries.length} onOpenOutline={c.outline.openOutline} findCount={c.find.messageCount} onOpenFind={c.find.openFind} conversationOnly={c.conversationOnly} onToggleConversation={c.toggleConversationOnly} largeReading={c.largeReading} onToggleLargeReading={c.toggleLargeReading} completionReminder={c.completionReminderEnabled} onToggleCompletionReminder={c.toggleCompletionReminder} />
          <AnswerJumpNotice state={c.answerJump.state} onRetry={c.answerJump.retry} onContinue={c.answerJump.continueSearch} onClear={c.answerJump.clear} />
          <TodoCompact plan={c.todoPlan} />
          <ChatTimeline session={session} events={c.events} streamEntries={c.streamEntries} toolResults={c.toolResults} busy={busy} cannotSend={cannotSend} sending={c.sending} hasMore={c.hasMore} loadingOlder={c.loadingOlder} typing={c.typing} onLoadOlder={c.loadOlder} onSuggestion={c.submit} scrollRef={c.scrollRef} onScroll={c.onScroll} detached={c.detached} unseenMessages={c.unseenMessages} onReturnToLatest={c.returnToLatest} conversationOnly={c.conversationOnly} largeReading={c.largeReading} onReuseQuestion={c.reuseQuestion} onStartNewSessionQuestion={c.startNewSessionQuestion} quoteCandidate={c.quoteSelection.candidate} onQuoteSelection={c.applySelectedAnswerQuote} onOpenQuotePicker={c.openAnswerQuotePicker} answerBookmarks={c.answerBookmarks} answerBookmarkPending={c.answerBookmarkPending} answerBookmarkStatus={c.answerBookmarkStatus} onToggleAnswerBookmark={c.toggleAnswerBookmark} locatedEventId={c.answerJump.state.status === 'located' && c.answerJump.state.highlight ? c.answerJump.state.eventId : undefined} onApplyClarification={c.applyClarification} onDecideToolApproval={c.decideToolApproval} />
          {recovery && !busy && !cannotSend ? <AnswerRecovery recovery={recovery} sending={c.sending} onContinue={() => void c.submit(ANSWER_RECOVERY_PROMPT, { answerOnly: true })} stepLimitSuggestion={recoveryAdvice.suggestion} stepLimitNote={recoveryAdvice.note} onOpenStepLimit={recoveryAdvice.suggestion != null ? () => c.openStepLimitDialog(recoveryAdvice.suggestion!) : undefined} toolBudgetSuggestion={recoveryToolBudgetAdvice.suggestion} toolBudgetNote={recoveryToolBudgetAdvice.note} onOpenToolBudget={recoveryToolBudgetAdvice.suggestion != null ? () => c.openToolBudgetDialog(recoveryToolBudgetAdvice.suggestion!) : undefined} /> : null}
          {!recovery && continuation && !busy && !cannotSend ? <ContinuationOffer offer={continuation} sending={c.sending} onContinue={() => void c.submit(continuationPrompt(continuation.kind))} /> : null}
          <ChatComposer textareaRef={c.composerRef} session={session} busy={busy} cannotSend={cannotSend} input={c.input} setInput={c.setInput} draftStatus={c.draftStatus} draftRestored={c.draftRestored} sending={c.sending} stopping={c.stopping} actionError={c.actionError} reuseNotice={c.reuseNotice} onSend={() => void c.submit()} onStop={() => void c.stopTurn()} pendingImages={c.pendingImages} uploadingImages={c.uploadingImages} onAddImages={c.uploadImages} onRemoveImage={c.removeImage} onRetryImage={c.retryImage} modeSaving={c.modeSaving} modeError={c.modeError} onModeChange={(mode) => void c.changeResponseMode(mode)} webToolsSaving={c.webToolsSaving} webToolsError={c.webToolsError} onToggleWebTools={() => void c.toggleWebTools()} queueSubmitting={c.queueSubmitting} queuePending={c.queuePending} queueEdit={c.queueEdit} queueEditError={c.queueEditError} queueNotice={c.queueNotice} onQueue={() => void c.enqueueFollowup()} onCancelQueued={(id) => void c.cancelQueuedFollowup(id)} onMoveQueued={(id, direction) => void c.moveQueuedFollowup(id, direction)} onStartQueueEdit={(id) => c.startQueueEdit(id)} onQueueEditChange={c.changeQueueEditText} onCancelQueueEdit={c.cancelQueueEdit} onSaveQueueEdit={() => void c.saveQueueEdit()} waitingForApproval={waitingForApproval} />
        </section>
        <SessionAside session={session} onReclaim={() => c.setReclaimOpen(true)} reclaiming={c.reclaiming} terminalOpen={terminal.terminalOpen} plan={c.todoPlan} budgetBlockedReason={budgetBlockedReason} onOpenBudget={c.openBudget} recordedFiles={c.recordedFiles} checkpoint={c.checkpoint} checkpointLoading={c.checkpointLoading} checkpointError={c.checkpointError} checkpointNotice={c.checkpointNotice} checkpointBlockedReason={checkpointBlockedReason} onOpenCheckpoint={c.openCheckpointDialog} checkpointRestoring={c.checkpointRestoring} onOpenCheckpointReset={c.openCheckpointResetDialog} onRestoreCheckpointReset={() => void c.restoreContextCheckpoint()} stepBlockedReason={stepLimitBlockedReason} onOpenStepLimit={c.openStepLimitDialog} stepLimitNotice={c.stepLimitNotice} toolBudgetBlockedReason={toolBudgetBlockedReason} onOpenToolBudget={c.openToolBudgetDialog} toolBudgetNotice={c.toolBudgetNotice} effortBlockedReason={effortBlockedReason} onOpenEffort={c.openEffortDialog} effortNotice={c.effortNotice} toolsBlockedReason={toolsBlockedReason} onOpenTools={c.openToolsDialog} toolsNotice={c.toolsNotice} instructions={session.user_instructions || ''} instructionBlockedReason={instructionBlockedReason} instructionNotice={c.instructionNotice} onOpenInstructions={c.openInstructionDialog} memoryBlockedReason={memoryBlockedReason} onOpenMemory={c.openMemoryDialog} memoryNotice={c.memoryNotice} confirmSaving={c.confirmSaving} confirmError={c.confirmError} confirmNotice={c.confirmNotice} confirmBlockedReason={confirmBlockedReason} onToggleConfirmToolCalls={() => void c.toggleConfirmToolCalls()} />
      </div>
      <SessionDialogs archiveOpen={c.archiveOpen} onCloseArchive={() => c.setArchiveOpen(false)} onConfirmArchive={c.archive} archiving={c.archiving} reclaimOpen={c.reclaimOpen} onCloseReclaim={() => c.setReclaimOpen(false)} onConfirmReclaim={c.reclaimSandbox} reclaiming={c.reclaiming} renameOpen={c.renameOpen} onCloseRename={() => c.setRenameOpen(false)} originalTitle={session.title || ''} renameValue={c.renameValue} setRenameValue={c.setRenameValue} renaming={c.renaming} onRename={c.rename} exportOpen={c.exportOpen} onCloseExport={c.closeExport} exportSession={{ id: session.id, title: session.title || '' }} />
      <SessionBudgetDialog open={c.budgetOpen} session={session} saving={c.budgetSaving} error={c.budgetError} onClearError={c.clearBudgetError} onClose={() => c.setBudgetOpen(false)} onSave={c.saveBudget} />
      <SessionModelDialog open={c.modelPickerOpen} session={session} saving={c.modelSaving} onClose={() => c.setModelPickerOpen(false)} onSave={c.saveSessionModel} />
      <SessionStepLimitDialog open={c.stepLimitDialogOpen} session={session} suggestedValue={c.stepLimitSuggestedDraft} saving={c.stepLimitSaving} error={c.stepLimitError} onClearError={c.clearStepLimitError} onClose={c.closeStepLimitDialog} onSave={c.saveStepLimit} returnFocus={() => document.querySelector<HTMLElement>('.answer-recovery-actions .btn-primary')} />
      <SessionToolBudgetDialog open={c.toolBudgetDialogOpen} session={session} suggestedValue={c.toolBudgetSuggestedDraft} saving={c.toolBudgetSaving} error={c.toolBudgetError} onClearError={c.clearToolBudgetError} onClose={c.closeToolBudgetDialog} onSave={c.saveToolBudget} returnFocus={() => document.querySelector<HTMLElement>('.answer-recovery-actions .btn-primary')} />
      <SessionEffortDialog open={c.effortDialogOpen} session={session} saving={c.effortSaving} error={c.effortError} onClearError={c.clearEffortError} onClose={c.closeEffortDialog} onSave={c.saveReasoningEffort} />
      <SessionToolsDialog open={c.toolsDialogOpen} session={session} saving={c.toolsSaving} error={c.toolsError} onClearError={c.clearToolsError} onClose={c.closeToolsDialog} onSave={c.saveDisabledTools} />
      <SessionInstructionsDialog open={c.instructionDialogOpen} session={session} saving={c.instructionSaving} error={c.instructionError} onClearError={c.clearInstructionError} onClose={c.closeInstructionDialog} onSave={c.saveUserInstructions} />
      <SessionMemoryDialog open={c.memoryDialogOpen} session={session} saving={c.memorySaving} error={c.memoryError} onClearError={c.clearMemoryError} onClose={c.closeMemoryDialog} onSave={c.saveMemoryStore} />
      <SessionContextCheckpointDialog open={c.checkpointDialogOpen} view={c.checkpoint} session={session} generating={c.checkpointGenerating} clearing={c.checkpointClearing} error={c.checkpointError} blockedReason={checkpointBlockedReason} onClose={c.closeCheckpointDialog} onGenerate={c.generateCheckpoint} onClear={c.clearCheckpoint} />
      <SessionContextResetDialog open={c.checkpointResetDialogOpen} view={c.checkpoint} resetting={c.checkpointResetting} error={c.checkpointError} onClearError={c.closeCheckpointResetDialog} onClose={c.closeCheckpointResetDialog} onReset={c.resetContextCheckpoint} />
      <SessionOutlineDialog open={c.outline.open} entries={c.outline.entries} hasMore={c.hasMore} onClose={c.outline.closeOutline} onJump={c.outline.jumpToEvent} />
      <SessionFindDialog open={c.find.open} messageCount={c.find.messageCount} query={c.find.query} result={c.find.result} onQueryChange={c.find.setQuery} onClose={c.find.closeFind} onJump={c.find.jumpToMessage} />
      <QuestionReuseDialog conflict={c.reuseConflict} onClose={c.closeReuseQuestion} onConfirm={c.confirmReuseQuestion} />
      <NewSessionReuseDialog question={c.newSessionQuestion} originTitle={session.title} sourceRunning={busy} onClose={c.closeNewSessionQuestion} onConfirm={c.confirmNewSessionQuestion} />
      <AnswerQuotePicker target={c.quoteTarget} hasExistingDraft={!!c.input} onClose={c.closeAnswerQuotePicker} onApply={c.applyAnswerQuote} />
      {terminal.terminalOpen ? <Suspense fallback={<div className="terminal-overlay"><div className="terminal-panel terminal-loading" role="status">正在加载沙箱终端…</div></div>}><TerminalPanel session={session} onClose={terminal.closeTerminal} /></Suspense> : null}
    </div>
  );
}
