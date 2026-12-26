import { useEffect, useId, useState } from 'react';
import { AlertCircle, Info, Wrench } from 'lucide-react';
import type { Session } from '../../types';
import { useUnsavedChanges } from '../../unsaved';
import { Button, Modal } from '../../components';
import { SESSION_CONTROLLABLE_TOOLS, disabledToolsFromDraft, sessionControllableAvailability } from './toolControlsModel';

type Props = { open: boolean; session: Session; saving: boolean; error: string; onClearError: () => void; onClose: () => void; onSave: (disabled: string[]) => Promise<boolean> };

function initialEnabled(session: Session): string[] {
  const availability = sessionControllableAvailability(session.agent);
  const disabled = new Set(session.disabled_tools || []);
  return SESSION_CONTROLLABLE_TOOLS.filter(t => availability[t.name] && !disabled.has(t.name)).map(t => t.name);
}

// Only the six controllable base tools are switched here. The frozen Agent, web toggle and meta tools are untouched.
export default function SessionToolsDialog({ open, session, saving, error, onClearError, onClose, onSave }: Props) {
  const hintId = useId();
  const errorId = useId();
  const [draft, setDraft] = useState<string[]>(() => initialEnabled(session));
  const [attempted, setAttempted] = useState(false);
  useEffect(() => { if (!open) return; setDraft(initialEnabled(session)); setAttempted(false); }, [open, session.id, (session.disabled_tools || []).join(',')]);
  const availability = sessionControllableAvailability(session.agent);
  const enabled = new Set(draft);
  const disabled = disabledToolsFromDraft(session.agent, draft);
  const initialDisabled = disabledToolsFromDraft(session.agent, initialEnabled(session));
  const dirty = JSON.stringify(disabled) !== JSON.stringify(initialDisabled);
  const busy = saving;
  const availableCount = SESSION_CONTROLLABLE_TOOLS.filter(t => availability[t.name]).length;
  const guardDescription = '本会话工具设置尚未保存。关闭后，这次更改不会生效。';
  useUnsavedChanges(open && dirty, { description: guardDescription });
  const toggle = (name: string) => {
    if (busy || !availability[name]) return;
    setDraft(prev => prev.includes(name) ? prev.filter(n => n !== name) : [...prev, name]);
    if (error) onClearError();
  };
  const save = async () => {
    setAttempted(true);
    if (busy || !dirty) return;
    const ok = await onSave(disabled);
    if (ok) onClose();
  };
  const reset = async () => {
    if (busy || (session.disabled_tools || []).length === 0) return;
    const ok = await onSave([]);
    if (ok) onClose();
  };
  const requestClose = () => { if (!busy) onClose(); };
  const modeHint = session.response_mode === 'direct'
    ? '当前答复方式是「纯对话」：模型暂时不会获得任何工具。这里保存的限制会在之后切回「执行」或「咨询」时生效。'
    : session.response_mode === 'consult'
      ? '当前答复方式是「咨询」：这里的限制同样生效，模型只能使用仍勾选的基础工具。'
      : '当前答复方式是「执行」：未勾选的基础工具不会提供给模型。';
  return <Modal open={open} onClose={requestClose} title="调整本会话工具" subtitle="暂停这个会话不需要的基础工具。只影响之后的回合，不修改智能体，也不影响其他会话。" size="sm" className="session-tools-dialog"
    closeGuard={dirty && !busy ? { description: guardDescription, confirmLabel: '放弃修改并关闭' } : undefined}
    footer={(modalRequestClose) => <><Button type="button" variant="ghost" size="sm" className="session-tools-reset" disabled={busy || (session.disabled_tools || []).length === 0} onClick={() => void reset()}>恢复全部可用</Button>
      <Button type="button" variant="secondary" disabled={busy} onClick={modalRequestClose}>取消</Button>
      <Button type="button" variant="primary" loading={saving} disabled={busy || !dirty} onClick={() => void save()}>保存工具设置</Button></>}>
    <div className="session-tools-body" aria-busy={busy}>
      <div className="session-tools-count"><Wrench size={15} aria-hidden="true" /><span>仍可用 <b>{availableCount - disabled.length}</b> 个基础工具</span><span className="session-tools-count-sep" aria-hidden="true">·</span><span>已停用 <b>{disabled.length}</b> 个</span></div>
      <fieldset className="session-tools-fieldset" disabled={busy}>
        <legend>本会话可用的基础工具</legend>
        {SESSION_CONTROLLABLE_TOOLS.map(tool => {
          const available = !!availability[tool.name];
          const checked = available && enabled.has(tool.name);
          return <label key={tool.name} className={'session-tool-option' + (available ? '' : ' is-unavailable')}>
            <input type="checkbox" checked={checked} disabled={busy || !available} onChange={() => toggle(tool.name)} />
            <span className="session-tool-option-text"><span className="session-tool-option-name">{tool.label}<code>{tool.name}</code>{!available ? <small>Agent 未启用</small> : null}</span><span className="session-tool-option-desc">{tool.description}{!available ? '（当前智能体快照没有提供这个工具）' : ''}</span></span>
          </label>;
        })}
      </fieldset>
      {attempted && !dirty ? <p className="session-tools-hint">没有需要保存的更改。</p> : null}
      {error ? <div id={errorId} className="session-tools-error" role="alert"><AlertCircle size={14} aria-hidden="true" /><span>{error}</span></div> : null}
      <p id={hintId} className="session-tools-hint">只能暂停 Agent 快照已经启用的工具；未启用的显示为不可选。停用项会留在设置里，即使之后切换答复方式也不会丢失。</p>
      <div className="session-tools-note"><Info size={15} aria-hidden="true" /><div>
        <p><strong>{modeHint}</strong></p>
        <p>这不只是减少模型可调用的工具：Bash 若仍可用，仍能执行命令并间接读写文件；因此它是行为约束，<strong>不是安全隔离或完整权限系统</strong>。模型可能尝试其他可用工具，任务也可能因工具受限而无法完成。</p>
        <p>这里只控制六个基础工具。WebSearch 与 WebFetch 仍由会话的联网开关管理；TodoWrite、Skill 与 MemoryWrite 不在这里调整。模型、预算、步骤上限与其他会话都不变，已有记录、工作区和文件也不会被删除。</p>
        <p>「恢复全部可用」会清空本会话的停用列表，改回 Agent 快照的原始工具；不会修改 Agent 本身。设置保存在服务器，刷新或换设备后仍然有效。</p>
      </div></div>
    </div>
  </Modal>;
}
