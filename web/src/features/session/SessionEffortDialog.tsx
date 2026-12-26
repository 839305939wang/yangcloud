import { useEffect, useId, useState } from 'react';
import { AlertCircle, Brain, Info } from 'lucide-react';
import type { Session } from '../../types';
import { useUnsavedChanges } from '../../unsaved';
import { Button, Modal } from '../../components';
import { EFFORT_INHERIT, effortOptionTitle, effortSourceText, effortValueFromDraft, effortValueText, initialEffortDraft } from './reasoningEffortChoice';

type Props = { open: boolean; session: Session; saving: boolean; error: string; onClearError: () => void; onClose: () => void; onSave: (value: string | null) => Promise<boolean> };

// Only this session's future model requests change. No Agent, history, tools or budget are rewritten.
export default function SessionEffortDialog({ open, session, saving, error, onClearError, onClose, onSave }: Props) {
  const groupName = useId();
  const formId = useId();
  const options = Array.isArray(session.reasoning_efforts) ? session.reasoning_efforts : [];
  const optionsKey = options.join('|');
  const initial = initialEffortDraft(session);
  const [draft, setDraft] = useState(initial);
  const [pending, setPending] = useState(false);
  useEffect(() => { if (open) setDraft(initialEffortDraft(session)); }, [open, session.id, initial, optionsKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = draft !== initial;
  const busy = saving || pending;
  const guardDescription = '推理强度设置尚未保存。关闭后，这次选择不会生效。';
  useUnsavedChanges(open && dirty && !busy, { description: guardDescription });

  const choose = (value: string) => { setDraft(value); if (error) onClearError(); };
  const save = async () => {
    if (busy || !dirty) return;
    setPending(true);
    const ok = await onSave(effortValueFromDraft(draft));
    setPending(false);
    if (ok) onClose();
  };
  const requestClose = () => { if (!busy) onClose(); };

  return <Modal open={open} onClose={requestClose} title='调整本会话推理强度' subtitle='为这个会话之后的模型请求选择一个推理强度；不改写智能体，也不影响其他会话。' size='sm' className='session-effort-dialog'
    closeGuard={dirty && !busy ? { description: guardDescription, confirmLabel: '放弃修改并关闭' } : undefined}
    footer={(modalRequestClose) => <><Button type='button' variant='secondary' disabled={busy} onClick={modalRequestClose}>取消</Button><Button type='submit' form={formId} variant='primary' loading={pending || saving} disabled={busy || !dirty}>保存强度</Button></>}>
    <form id={formId} className='session-effort-form' aria-busy={busy} onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <div className='session-effort-current'>
        <span>当前生效</span><b>{effortValueText(session.reasoning_effort)}</b>
        <small>{effortSourceText(session.reasoning_effort_source)}</small>
      </div>
      <fieldset className='session-effort-fieldset'>
        <legend>选择这个会话的推理强度</legend>
        <label className={'session-effort-option' + (draft === EFFORT_INHERIT ? ' is-checked' : '')}>
          <input type='radio' name={groupName} value={EFFORT_INHERIT} checked={draft === EFFORT_INHERIT} onChange={() => choose(EFFORT_INHERIT)} disabled={busy} />
          <span><b>沿用 Agent 设置</b><small>清除本会话选择。智能体快照的档位与当前模型兼容时采用它，否则使用模型默认。</small></span>
        </label>
        {options.map(value => <label key={value} className={'session-effort-option' + (draft === value ? ' is-checked' : '')}>
          <input type='radio' name={groupName} value={value} checked={draft === value} onChange={() => choose(value)} disabled={busy} />
          <span><b>{effortOptionTitle(value)}</b>{value === (session.reasoning_effort || '') && session.reasoning_effort_source === 'agent' ? <em>Agent 当前档位</em> : null}{value === (session.reasoning_effort || '') && session.reasoning_effort_source === 'session' ? <em>本会话当前档位</em> : null}</span>
        </label>)}
      </fieldset>
      {options.length === 0 ? <p className='session-effort-empty'>当前模型没有提供可调的推理强度档位。可以保存「沿用 Agent 设置」来清除之前的本会话选择。</p> : null}
      {error ? <div className='session-effort-error' role='alert'><AlertCircle size={14} aria-hidden='true' /><span>{error}</span></div> : null}
      <div className='session-effort-note'><Info size={15} aria-hidden='true' /><div>
        <p><strong>只改变这个会话之后的模型请求。</strong>档位由当前模型和它的服务商定义，可能影响思考过程、用时、token 用量与费用；不保证结果更准确，也不保证更高档位一定更慢。</p>
        <p>没有发送到当前模型支持的档位时，请求不会带上强度字段。这里的选择只在这个会话覆盖有效；切换模型后，如果新模型不支持所选档位，会自动恢复为沿用 Agent 设置。</p>
        <p>不会修改 Agent 快照、已有对话、文件、工具、预算与步骤上限。保存本身不发起模型调用，也不会立即产生回复。</p>
      </div></div>
    </form>
  </Modal>;
}
