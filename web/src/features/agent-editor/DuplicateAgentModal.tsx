import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { Copy } from 'lucide-react';
import { cloudApi, errorMessage } from '../../api';
import type { Agent } from '../../types';
import { Button, Field, Modal } from '../../ui';

const NAME_SUFFIX = ' · 副本';
const NAME_MAX = 256;

export function suggestedCopyName(name: string): string {
  const base = (name || '').trim() || '智能体';
  return base.slice(0, NAME_MAX - NAME_SUFFIX.length) + NAME_SUFFIX;
}

export default function DuplicateAgentModal({ source, onClose, onCreated, returnFocus }: {
  source: Agent | null;
  onClose: () => void;
  onCreated: (created: Agent) => void;
  /** Fallback opener when the menu item that launched this dialog unmounts on close. */
  returnFocus?: () => HTMLElement | null;
}) {
  const [name, setName] = useState('');
  const [initial, setInitial] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [attempted, setAttempted] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const pendingSelectRef = useRef<string | null>(null);

  useEffect(() => {
    if (!source) return;
    const suggested = suggestedCopyName(source.name);
    setName(suggested);
    setInitial(suggested);
    setBusy(false);
    setError('');
    setAttempted(false);
    // Select only after React commits the suggested value to the input. Selecting
    // in the same animation frame as the state update can leave the caret at the
    // end, so typing would append instead of replacing the suggested name.
    pendingSelectRef.current = source.id;
  }, [source?.id]);

  useLayoutEffect(() => {
    if (!source || pendingSelectRef.current !== source.id) return;
    const input = inputRef.current;
    if (!input || input.value !== suggestedCopyName(source.name)) return;
    input.focus({ preventScroll: true });
    input.select();
    pendingSelectRef.current = null;
  }, [source?.id, source?.name, name]);

  if (!source) return null;
  const trimmed = name.trim();
  const clientError = !trimmed ? '请给副本起个名字。' : trimmed.length > NAME_MAX ? '名称不能超过 256 个字符。' : '';
  const shownError = error || (attempted ? clientError : '');
  const errorId = 'duplicate-agent-error';
  const dirty = name !== initial;

  async function submit(event?: FormEvent) {
    event?.preventDefault();
    if (busy || !source) return;
    setAttempted(true);
    if (clientError) {
      setError('');
      requestAnimationFrame(() => inputRef.current?.focus());
      return;
    }
    setBusy(true);
    setError('');
    let created: Agent;
    try {
      created = await cloudApi<Agent>('/agents/' + source.id + '/duplicate', { method: 'POST', body: { name: trimmed } });
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
      requestAnimationFrame(() => inputRef.current?.focus());
      return;
    }
    setBusy(false);
    onCreated(created);
  }

  const close = () => { if (!busy) onClose(); };

  return (
    <Modal
      open
      onClose={close}
      returnFocus={returnFocus}
      title="复制智能体"
      subtitle="以当前配置创建一个独立的新智能体，副本可以单独修改、归档和继续训练你的工作流。"
      size="md"
      className="modal-duplicate-agent"
      closeGuard={dirty && !busy ? {
        title: '放弃创建智能体副本？',
        description: '已修改的副本名称不会保存，也不会创建任何新智能体。',
        confirmLabel: '放弃并关闭',
      } : undefined}
      footer={requestClose => (
        <>
          <Button variant="ghost" disabled={busy} onClick={() => requestClose()}>取消</Button>
          <Button type="submit" form="duplicate-agent-form" variant="primary" loading={busy}>
            <Copy size={15} aria-hidden="true" />创建副本
          </Button>
        </>
      )}
    >
      <form id="duplicate-agent-form" className="duplicate-agent-form" onSubmit={submit} noValidate aria-busy={busy || undefined}>
        <div className="duplicate-agent-source">
          <div className="duplicate-agent-source-name">
            <span>复制来源</span>
            <strong>{source.name}</strong>
          </div>
          <span className="duplicate-agent-source-state">{source.archived_at ? '已归档' : '运行中'} · 当前 v{source.version}</span>
        </div>
        <Field label="副本名称" required hint="已填入建议名称，可以直接修改；最多 256 个字符，之后仍可重命名。">
          <input
            ref={inputRef}
            className="input"
            name="name"
            value={name}
            maxLength={NAME_MAX}
            autoComplete="off"
            disabled={busy}
            onChange={event => { setName(event.target.value); setError(''); }}
            aria-invalid={attempted && !!clientError ? true : undefined}
            aria-describedby={attempted && clientError ? errorId : undefined}
          />
        </Field>
        {shownError ? <div id={errorId} className="form-error duplicate-agent-error" role="alert">{shownError}</div> : null}
        <div className="duplicate-agent-note">
          <b>会复制的内容</b>
          <p>当前版本的模型与推理设置、系统提示词、工具、技能绑定、MCP、扩展元数据与多智能体配置。</p>
          <p>副本从运行中的 v1 开始，可独立编辑；不会复制历史版本、会话记录或已上传文件，原智能体保持不变。</p>
        </div>
      </form>
    </Modal>
  );
}
