import { AlertCircle, Bookmark } from 'lucide-react';
import { answerJumpMessage, type AnswerJumpState } from './answerJump';

type Props = { state: AnswerJumpState; onRetry: () => void; onContinue: () => void; onClear: () => void };

/** Slim inline feedback for a saved-answer location request; it never represents a model or history mutation. */
export default function AnswerJumpNotice({ state, onRetry, onContinue, onClear }: Props) {
  if (state.status === 'idle') return null;
  const message = answerJumpMessage(state);
  if (state.status === 'locating' || state.status === 'located') {
    return (
      <div className={'answer-jump-banner ' + (state.status === 'located' ? 'is-located' : 'is-locating')} role="status" aria-live="polite" data-answer-jump={state.status}>
        {state.status === 'located' ? <Bookmark size={15} aria-hidden="true" /> : <span className="answer-jump-dot" aria-hidden="true" />}
        <span className="answer-jump-copy">{message}</span>
      </div>
    );
  }
  return (
    <div className="answer-jump-banner is-problem" role="alert" data-answer-jump={state.status}>
      <AlertCircle size={16} aria-hidden="true" />
      <span className="answer-jump-copy">{message}</span>
      <span className="answer-jump-actions">
        {state.status === 'missing' && state.canContinue ? <button type="button" className="answer-jump-action" onClick={onContinue}>继续查找更早记录</button> : null}
        {state.status === 'error' ? <button type="button" className="answer-jump-action" onClick={onRetry}>重试</button> : null}
        <button type="button" className="answer-jump-dismiss" onClick={onClear}>清除提示</button>
      </span>
    </div>
  );
}
