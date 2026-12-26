import { useEffect, useId, useState } from 'react';
import { AlertCircle, Info } from 'lucide-react';
import type { Session } from '../../types';
import { useUnsavedChanges } from '../../unsaved';
import { Button, Modal } from '../../components';

const MAX_INSTRUCTION_CHARS = 4000;

// Match the server's canonical draft (CRLF, NUL and surrounding whitespace) before counting or saving.
function canonicalDraft(value: string): string {
  return value.replace(/\r\n?/g, '\n').replace(/\u0000/g, '').trim();
}

type Props = { open: boolean; session: Session; saving: boolean; error: string; onClearError: () => void; onClose: () => void; onSave: (value: string) => Promise<boolean> };

// Prompt-level user guidance for this session only. It never edits the Agent or grants capabilities.
export default function SessionInstructionsDialog({ open, session, saving, error, onClearError, onClose, onSave }: Props) {
  const inputId = useId();
  const hintId = useId();
  const errorId = useId();
  const formId = useId();
  const baseline = session.user_instructions || '';
  const [draft, setDraft] = useState(baseline);
  const [pending, setPending] = useState(false);
  useEffect(() => {
    if (!open) return;
    setDraft(baseline); setPending(false);
  }, [open, session.id, session.user_instructions]);
  const normalized = canonicalDraft(draft);
  const characters = Array.from(normalized).length;
  const tooLong = characters > MAX_INSTRUCTION_CHARS;
  const dirty = normalized !== baseline;
  const busy = saving || pending;
  const guardDescription = '本会话补充要求尚未保存。关闭后，这次修改不会生效。';
  useUnsavedChanges(open && dirty && !busy, { description: guardDescription });
  const changeDraft = (value: string) => { setDraft(value); if (error) onClearError(); };
  const save = async () => {
    if (busy || tooLong || !dirty) return;
    setPending(true);
    const ok = await onSave(normalized);
    setPending(false);
    if (ok) onClose();
  };
  const requestClose = () => { if (!busy) onClose(); };

  return <Modal open={open} onClose={requestClose} returnFocus={() => document.querySelector<HTMLElement>('.session-instruction-open-button')} title='本会话补充要求' subtitle='给这个会话之后的回合留存持久有效的偏好或工作约定。它只是提示，不会改写智能体，也不会增加任何能力。' size='sm' className='session-instruction-dialog'
    closeGuard={dirty && !busy ? { description: guardDescription, confirmLabel: '放弃修改并关闭' } : undefined}
    footer={(modalRequestClose) => <><Button type='button' variant='secondary' disabled={busy} onClick={() => { if (!busy) modalRequestClose(); }}>取消</Button><Button type='submit' form={formId} variant='primary' loading={pending} disabled={busy || !dirty || tooLong}>{baseline && !normalized ? '保存并清除要求' : '保存要求'}</Button></>}>
    <form id={formId} className='session-instruction-form' aria-busy={busy} onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <div className='session-instruction-label-row'><label className='session-instruction-label' htmlFor={inputId}>给之后回合的补充要求</label><span className={'session-instruction-count' + (tooLong ? ' is-over' : '')} aria-live='polite'>{characters} / {MAX_INSTRUCTION_CHARS} 字符</span></div>
      <textarea id={inputId} className='input session-instruction-input' rows={7} value={draft} onChange={(event) => changeDraft(event.target.value)} aria-invalid={tooLong ? true : undefined} aria-describedby={hintId + (tooLong ? ' ' + errorId : '')} placeholder='例如：回答先给结论，再解释依据。提到工作区文件时写出完整路径。' disabled={busy} />
      <p id={hintId} className='session-instruction-hint'>保存后，后续模型回合会持续收到这段补充要求。保存本身不会发起模型调用，也不会立即产生回复。清空内容并保存可移除要求。</p>
      {tooLong ? <div id={errorId} className='session-instruction-error' role='alert'><AlertCircle size={14} aria-hidden='true' /><span>补充要求最多 4000 个字符；请缩短后再保存。原要求没有变化。</span></div> : null}
      {error ? <div className='session-instruction-error session-instruction-save-error' role='alert'><AlertCircle size={14} aria-hidden='true' /><span>{error}</span></div> : null}
      <div className='session-instruction-note'><Info size={15} aria-hidden='true' /><div>
        <p><strong>这是给模型的补充提示，不是权限或安全规则。</strong>模型可能忽略、误解或无法完全遵守；若与平台规则或当前答复模式冲突，以平台规则为准。</p>
        <p>不会修改智能体快照、已有记录或文件，也不会改变工具、模型、预算和每轮步骤上限；不能借此启用工具或绕过限制。</p>
        <p>要求保存在当前工作区，工作区成员均可查看和编辑；其他会话和智能体不受影响。</p>
      </div></div>
    </form>
  </Modal>;
}