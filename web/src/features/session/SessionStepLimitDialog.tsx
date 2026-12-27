import { useEffect, useId, useState } from 'react';
import { AlertCircle, Gauge, Info } from 'lucide-react';
import type { Session } from '../../types';
import { useUnsavedChanges } from '../../unsaved';
import { Button, Modal } from '../../components';
import { parseStepLimitInput } from './stepLimitModel';

type Props = { open: boolean; session: Session; suggestedValue?: number | null; saving: boolean; error: string; onClearError: () => void; onClose: () => void; onSave: (value: number | null) => Promise<boolean>; returnFocus?: () => HTMLElement | null };

// This dialog only changes the next-turn allowance. It never edits the Agent, history or budget.
export default function SessionStepLimitDialog({ open, session, suggestedValue = null, saving, error, onClearError, onClose, onSave, returnFocus }: Props) {
  const inputId = useId();
  const hintId = useId();
  const errorId = useId();
  const formId = useId();
  const defaultSteps = session.default_max_steps ?? 12;
  const current = session.max_steps ?? defaultSteps;
  const overridden = session.max_steps_source === 'session';
  const initialDraft = String(current);
  const [draft, setDraft] = useState(initialDraft);
  const [edited, setEdited] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [pendingAction, setPendingAction] = useState<'save' | 'reset' | null>(null);
  useEffect(() => {
    if (!open) return;
    setDraft(String(suggestedValue ?? current)); setEdited(false); setAttempted(false); setPendingAction(null);
  }, [open, current, suggestedValue]);
  const parsed = parseStepLimitInput(draft);
  const draftDirty = draft !== initialDraft;
  const fieldError = attempted || draftDirty ? (parsed.ok ? '' : parsed.error) : '';
  const busy = saving || pendingAction != null;
  const guardDescription = '步骤上限修改尚未保存。关闭后，这次输入不会生效。';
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
  const modeHint = session.response_mode === 'consult'
    ? '当前答复方式是「咨询」：每次咨询最多 5 个步骤；设置超过 5 步时仍按 5 步执行。'
    : session.response_mode === 'direct'
      ? '当前答复方式是「纯对话」：每轮固定 1 个步骤，不提供工具，此上限暂不生效。'
      : '当前答复方式是「执行」：按这里的每轮步骤上限执行。';

  return <Modal open={open} onClose={requestClose} title="调整每轮步骤上限" subtitle="为这个会话的复杂任务留出更多步骤；只影响之后的回合，不改写智能体，也不改变服务器默认值。" size="sm" className="session-step-dialog"
    returnFocus={returnFocus}
    closeGuard={userChanged && !busy ? { description: guardDescription, confirmLabel: '放弃修改并关闭' } : undefined}
    footer={<><Button type="button" variant="ghost" size="sm" className="session-step-reset" disabled={busy || !overridden} loading={pendingAction === 'reset'} onClick={() => void reset()}>恢复默认</Button>
      <Button type="button" variant="secondary" disabled={busy} onClick={requestClose}>取消</Button>
      <Button type="submit" form={formId} variant="primary" loading={pendingAction === 'save'} disabled={busy || !parsed.ok || !draftDirty}>保存上限</Button></>}>
    <form id={formId} className="session-step-form" aria-busy={busy} onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <div className="session-step-stats">
        <div className="session-step-stat"><span>当前每轮上限</span><b>{current} <small>步</small></b><p>{overridden ? '来自本会话设置' : '来自服务器默认'}</p></div>
        <div className="session-step-stat"><span>服务器默认</span><b>{defaultSteps} <small>步</small></b><p>不会随本会话改变</p></div>
      </div>
      <label className="session-step-label" htmlFor={inputId}>新的每轮步骤上限</label>
      <div className="session-step-input-row">
        <input id={inputId} className="input" type="number" inputMode="numeric" min="1" max="64" step="1" value={draft} onChange={(event) => changeDraft(event.target.value)} aria-invalid={fieldError ? true : undefined} aria-describedby={fieldError ? hintId + ' ' + errorId : hintId} placeholder="例如 20" disabled={busy} autoComplete="off" />
        <span>步</span>
      </div>
      <p id={hintId} className="session-step-hint">输入 1–64 的整数。普通执行回合的最后一个步骤会自动要求模型基于已有信息收尾，这一步也计入上限；同一步失败后的有限重试是额外模型调用，可能增加费用与时间，不计入步骤数。</p>
      {fieldError ? <div id={errorId} className="session-step-error" role="alert"><AlertCircle size={14} aria-hidden="true" /><span>{fieldError}</span></div> : null}
      {error ? <div className="session-step-error session-step-save-error" role="alert"><AlertCircle size={14} aria-hidden="true" /><span>{error}</span></div> : null}
      <div className="session-step-note"><Info size={15} aria-hidden="true" /><div>
        <p><strong>只改变这个会话之后的普通回合。</strong>调高上限让复杂任务有机会多做几步，但不保证成功，也可能增加模型调用费用。已有记录、Agent 设置、预算和其他会话都不变。</p>
        <p>{modeHint} 纯对话与整理回复固定 1 个步骤。之后更换答复方式也不会丢失这里保存的设置。</p>
        <p>预算仍会在每次模型调用前检查；它是软上限，正在进行的调用可能让总费用略超。</p>
        <p>{overridden ? '「恢复默认」会清除本会话的单独设置，改用服务器当前的默认值。' : '服务器默认值由部署配置决定；这里可以只为当前会话覆盖它。'}</p>
      </div></div>
    </form>
  </Modal>;
}
