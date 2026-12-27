import { useEffect, useId, useState } from 'react';
import { AlertCircle, Info } from 'lucide-react';
import type { Session } from '../../types';
import { useUnsavedChanges } from '../../unsaved';
import { Button, Modal } from '../../components';
import { DEFAULT_SESSION_TOOL_CALLS, MAX_SESSION_TOOL_CALLS, parseToolBudgetInput } from './toolBudgetModel';

type Props = { open: boolean; session: Session; suggestedValue?: number | null; saving: boolean; error: string; onClearError: () => void; onClose: () => void; onSave: (value: number | null) => Promise<boolean>; returnFocus?: () => HTMLElement | null };

// This dialog only changes the next-turn tool-call allowance. It never edits the Agent, history, tools or budget.
export default function SessionToolBudgetDialog({ open, session, suggestedValue = null, saving, error, onClearError, onClose, onSave, returnFocus }: Props) {
  const inputId = useId();
  const hintId = useId();
  const errorId = useId();
  const formId = useId();
  const defaultCalls = session.default_max_tool_calls ?? DEFAULT_SESSION_TOOL_CALLS;
  const current = session.max_tool_calls ?? defaultCalls;
  const overridden = session.max_tool_calls_source === 'session';
  const initialDraft = String(current);
  const [draft, setDraft] = useState(initialDraft);
  const [edited, setEdited] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [pendingAction, setPendingAction] = useState<'save' | 'reset' | null>(null);
  useEffect(() => {
    if (!open) return;
    setDraft(String(suggestedValue ?? current)); setEdited(false); setAttempted(false); setPendingAction(null);
  }, [open, current, suggestedValue]);
  const parsed = parseToolBudgetInput(draft);
  const draftDirty = draft !== initialDraft;
  const fieldError = attempted || draftDirty ? (parsed.ok ? '' : parsed.error) : '';
  const busy = saving || pendingAction != null;
  const guardDescription = '工具调用上限修改尚未保存。关闭后，这次输入不会生效。';
  // A prefilled suggestion is a starting point, not a user edit: it can be saved immediately
  // but cancelling it should not claim the user typed changes that need discarding.
  const userChanged = edited && draftDirty;
  useUnsavedChanges(open && userChanged, { description: guardDescription });

  const changeDraft = (value: string) => { setDraft(value); setEdited(true); if (error) onClearError(); };
  const save = async () => {
    setAttempted(true);
    if (busy || !parsed.ok || !draftDirty) return;
    setPendingAction('save');
    const ok = await onSave(parsed.value);
    setPendingAction(null);
    if (ok) onClose();
  };
  const reset = async () => {
    if (busy || !overridden) return;
    setPendingAction('reset');
    const ok = await onSave(null);
    setPendingAction(null);
    if (ok) onClose();
  };
  const requestClose = () => { if (!busy) onClose(); };
  const modeHint = session.response_mode === 'direct'
    ? '当前答复方式是「纯对话」：每轮不提供工具，此上限暂不生效。'
    : '当前答复方式是「' + (session.response_mode === 'consult' ? '咨询' : '执行') + '」：每回合最多真正执行这里的工具调用次数。';

  return <Modal open={open} onClose={requestClose} title="调整每轮工具调用上限" subtitle="为这个会话的复杂任务留出更多工具调用次数；只影响之后的回合，不改写智能体，也不改变服务器默认值。" size="sm" className="session-step-dialog session-tool-budget-dialog"
    returnFocus={returnFocus}
    closeGuard={userChanged && !busy ? { description: guardDescription, confirmLabel: '放弃修改并关闭' } : undefined}
    footer={<><Button type="button" variant="ghost" size="sm" className="session-step-reset" disabled={busy || !overridden} loading={pendingAction === 'reset'} onClick={() => void reset()}>恢复默认</Button>
      <Button type="button" variant="secondary" disabled={busy} onClick={requestClose}>取消</Button>
      <Button type="submit" form={formId} variant="primary" loading={pendingAction === 'save'} disabled={busy || !parsed.ok || !draftDirty}>保存上限</Button></>}>
    <form id={formId} className="session-step-form" aria-busy={busy} onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <div className="session-step-stats">
        <div className="session-step-stat"><span>当前每轮上限</span><b>{current} <small>次</small></b><p>{overridden ? '来自本会话设置' : '来自服务器默认'}</p></div>
        <div className="session-step-stat"><span>服务器默认</span><b>{defaultCalls} <small>次</small></b><p>不会随本会话改变</p></div>
      </div>
      <label className="session-step-label" htmlFor={inputId}>新的每轮工具调用上限</label>
      <div className="session-step-input-row">
        <input id={inputId} className="input" type="number" inputMode="numeric" min="1" max={MAX_SESSION_TOOL_CALLS} step="1" value={draft} onChange={(event) => changeDraft(event.target.value)} aria-invalid={fieldError ? true : undefined} aria-describedby={fieldError ? hintId + ' ' + errorId : hintId} placeholder="例如 40" disabled={busy} autoComplete="off" />
        <span>次</span>
      </div>
      <p id={hintId} className="session-step-hint">输入 1–100 的整数。每次真正开始执行的工具调用计 1 次，包含执行失败的工具调用；同一回合内参数完全相同的成功只读调用复用已有结果，不重复计数。校验未通过、工具不可用或未获批准的调用不会执行，也不计数。</p>
      {fieldError ? <div id={errorId} className="session-step-error" role="alert"><AlertCircle size={14} aria-hidden="true" /><span>{fieldError}</span></div> : null}
      {error ? <div className="session-step-error session-step-save-error" role="alert"><AlertCircle size={14} aria-hidden="true" /><span>{error}</span></div> : null}
      <div className="session-step-note"><Info size={15} aria-hidden="true" /><div>
        <p><strong>只改变这个会话之后的普通回合。</strong>调高上限让复杂任务有机会多执行几次工具，但不保证成功，也可能增加模型调用与工具费用。已有记录、Agent 设置、预算和其他会话都不变。</p>
        <p>{modeHint} 达到上限后，系统会停用工具并要求模型基于已有结果收尾；收尾会停止继续调查。收尾失败后的有限重试是额外模型调用，不执行工具，也不计入调用次数。纯对话与整理回复固定不提供工具。之后更换答复方式也不会丢失这里保存的设置。</p>
        <p>每轮步骤上限仍独立生效，先达到哪一个限制就先按哪一个收尾。预算仍会在每次模型调用前检查；它是软上限，正在进行的调用可能让总费用略超。</p>
        <p>{overridden ? '「恢复默认」会清除本会话的单独设置，改用服务器当前的默认值。' : '服务器默认值由部署配置决定；这里可以只为当前会话覆盖它。'}</p>
      </div></div>
    </form>
  </Modal>;
}
