import { useEffect, useId, useState } from 'react';
import { AlertCircle, Coins, Info } from 'lucide-react';
import type { Session } from '../../types';
import { credits } from '../../util';
import { useUnsavedChanges } from '../../unsaved';
import { Button, Modal } from '../../components';
import { budgetUsageText, formatBudgetInput, parseBudgetInput, summarizeBudget } from './budgetModel';

type Props = { open: boolean; session: Session; saving: boolean; error: string; onClearError: () => void; onClose: () => void; onSave: (max: number | null) => Promise<boolean> };

// A user can revise or remove the soft cap without creating a new session or editing its Agent.
export default function SessionBudgetDialog({ open, session, saving, error, onClearError, onClose, onSave }: Props) {
  const inputId = useId();
  const hintId = useId();
  const errorId = useId();
  const formId = useId();
  const summary = summarizeBudget(session.usage?.total_credits, session.budget?.max_credit_cost);
  const currentLimit = summary.limit;
  const initialDraft = formatBudgetInput(currentLimit);
  const [draft, setDraft] = useState(initialDraft);
  const [attempted, setAttempted] = useState(false);
  const [pendingAction, setPendingAction] = useState<'save' | 'remove' | null>(null);
  useEffect(() => {
    if (!open) return;
    setDraft(formatBudgetInput(currentLimit)); setAttempted(false); setPendingAction(null);
  }, [open, currentLimit]);

  const parsed = parseBudgetInput(draft);
  const proposed = parsed.ok ? parsed.value : null;
  const draftDirty = draft !== initialDraft;
  const fieldError = attempted || draftDirty ? (parsed.ok ? '' : parsed.error) : '';
  const proposedBelowUsed = proposed != null && proposed <= summary.used;
  const busy = saving || pendingAction != null;
  const guardDescription = '预算修改尚未保存。关闭后，这次输入不会生效。';
  useUnsavedChanges(open && draftDirty, { description: guardDescription });

  const changeDraft = (value: string) => {
    setDraft(value);
    if (error) onClearError();
  };
  const save = async () => {
    setAttempted(true);
    if (pendingAction || saving || !parsed.ok || !draftDirty) return;
    setPendingAction('save');
    const ok = await onSave(parsed.value);
    setPendingAction(null);
    if (ok) onClose();
  };
  const remove = async () => {
    if (pendingAction || saving || currentLimit == null) return;
    setPendingAction('remove');
    const ok = await onSave(null);
    setPendingAction(null);
    if (ok) onClose();
  };
  const requestClose = () => { if (!busy) onClose(); };

  return <Modal open={open} onClose={requestClose} title={currentLimit == null ? '设置会话预算' : '调整会话预算'} subtitle="只约束本会话之后的模型调用，不修改 Agent，也不会退回已经产生的费用。" size="sm" className="session-budget-dialog"
    closeGuard={draftDirty && !busy ? { description: guardDescription, confirmLabel: '放弃修改并关闭' } : undefined}
    footer={<>
      {currentLimit != null ? <Button type="button" variant="ghost" size="sm" className="session-budget-remove" disabled={busy} loading={pendingAction === 'remove'} onClick={() => void remove()}>移除上限</Button> : null}
      <Button type="button" variant="secondary" disabled={busy} onClick={requestClose}>取消</Button>
      <Button type="submit" form={formId} variant="primary" loading={pendingAction === 'save'} disabled={busy || !draftDirty}>保存上限</Button>
    </>}>
    <form id={formId} className="session-budget-form" aria-busy={busy} onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <div className="session-budget-stats">
        <div className="session-budget-stat"><span>本会话已产生费用</span><b>{credits(summary.used)} <small>credits</small></b></div>
        <div className="session-budget-stat"><span>当前上限</span><b>{currentLimit == null ? '未设置' : <>{credits(currentLimit)} <small>credits</small></>}</b>{currentLimit != null ? <p className="session-budget-current">{budgetUsageText(summary)}</p> : null}</div>
      </div>
      <label className="session-budget-label" htmlFor={inputId}>新的预算上限</label>
      <div className="session-budget-input-row">
        <input id={inputId} className="input" type="number" inputMode="decimal" min="0.01" step="0.01" value={draft} onChange={(event) => changeDraft(event.target.value)} aria-invalid={fieldError ? true : undefined} aria-describedby={fieldError ? hintId + ' ' + errorId : hintId} placeholder="例如 5" disabled={busy} autoComplete="off" />
        <span>credits</span>
      </div>
      <p id={hintId} className="session-budget-hint">输入大于 0 的 Credits 金额（1 credit = $0.01 USD）。当前已产生 {credits(summary.used)} credits。</p>
      {fieldError ? <div id={errorId} className="session-budget-error" role="alert"><AlertCircle size={14} aria-hidden="true" /><span>{fieldError}</span></div> : null}
      {proposedBelowUsed ? <div className="session-budget-warning" role="status"><AlertCircle size={15} aria-hidden="true" /><span>这个上限不高于本会话已产生的费用（{credits(summary.used)} credits）。保存后，下一次模型调用前就会停止；已经产生的费用不会退回。</span></div> : null}
      {error ? <div className="session-budget-error session-budget-save-error" role="alert"><AlertCircle size={14} aria-hidden="true" /><span>{error}</span></div> : null}
      <div className="session-budget-note"><Info size={15} aria-hidden="true" /><div>
        <p>预算是<strong>软上限</strong>：每次模型调用前检查，达到上限后不再发起新的模型调用；正在进行的一次调用仍可能让总费用略超。</p>
        <p>修改只影响之后的调用。已有回复、工具记录和工作区文件都会保留。</p>
        {currentLimit != null ? <p>移除上限只取消这道会话预算，不会删除会话内容或已结算的费用。</p> : null}
      </div></div>
    </form>
  </Modal>;
}
