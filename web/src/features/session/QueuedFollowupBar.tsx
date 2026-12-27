import { useEffect, useRef } from 'react';
import { AlertCircle, ArrowDown, ArrowUp, Check, Clock3, Pencil, Undo2, X } from 'lucide-react';
import { Button } from '../../ui';
import type { QueuedFollowup } from '../../types';
import { FOLLOWUP_MAX_CHARS, queuedFollowupChars, queuedFollowupPreview, type QueueEdit, type QueuePending } from './queuedFollowup';

type Props = {
  followups: QueuedFollowup[];
  queuePending?: QueuePending | null;
  queueSubmitting?: boolean;
  queueEdit?: QueueEdit | null;
  queueEditError?: string;
  queueNotice?: string;
  onCancel: (id: string) => void;
  onMove?: (id: string, direction: 'up' | 'down') => void;
  onStartEdit?: (id: string) => void;
  onEditChange?: (text: string) => void;
  onCancelEdit?: () => void;
  onSaveEdit?: () => void;
};

/** Visible next-turn messages held by the server in send order. Editing or swapping them only
 * changes pending metadata; nothing becomes a chat message until the runner promotes it. */
export default function QueuedFollowupBar({ followups, queuePending = null, queueSubmitting = false, queueEdit = null, queueEditError = '', queueNotice = '', onCancel, onMove, onStartEdit, onEditChange, onCancelEdit, onSaveEdit }: Props) {
  const containerRef = useRef<HTMLElement>(null);
  const editInputRef = useRef<HTMLTextAreaElement>(null);
  const prevEditIdRef = useRef<string | null>(null);
  const moveFocusRef = useRef<{ id: string; direction: 'up' | 'down' } | null>(null);

  // Entering edit mode focuses the textarea; leaving it (save, cancel, or a server promotion)
  // returns focus to that item's Edit button when it still exists.
  useEffect(() => {
    const editId = queueEdit?.id ?? null;
    const prev = prevEditIdRef.current;
    prevEditIdRef.current = editId;
    if (editId) {
      const el = editInputRef.current;
      if (el) { el.focus({ preventScroll: true }); el.setSelectionRange(el.value.length, el.value.length); }
      return;
    }
    if (prev && containerRef.current) {
      const buttons = Array.from(containerRef.current.querySelectorAll<HTMLButtonElement>('[data-queue-action="edit"]'));
      buttons.find(btn => btn.dataset.followupId === prev)?.focus({ preventScroll: true });
    }
  }, [queueEdit?.id]);

  // A local validation failure leaves the editor open; return focus to the textarea so the
  // linked alert/hint are announced and the user can correct the text immediately.
  useEffect(() => {
    if (!queueEditError || !queueEdit?.id) return;
    const el = editInputRef.current;
    if (el) { el.focus({ preventScroll: true }); el.setSelectionRange(el.value.length, el.value.length); }
  }, [queueEditError, queueEdit?.id]);

  // After a move settles, keep focus on the same-direction control so keyboard users can
  // repeat the move; at the new boundary hand focus to the opposite control.
  useEffect(() => {
    const target = moveFocusRef.current;
    if (!target || queuePending) return;
    moveFocusRef.current = null;
    const root = containerRef.current;
    if (!root) return;
    const index = followups.findIndex(item => item.id === target.id);
    if (index < 0) return;
    const canRepeat = target.direction === 'up' ? index > 0 : index < followups.length - 1;
    const action = canRepeat ? target.direction : (target.direction === 'up' ? 'down' : 'up');
    const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-queue-action]'));
    buttons.find(btn => btn.dataset.followupId === target.id && btn.dataset.queueAction === action)?.focus({ preventScroll: true });
  }, [followups, queuePending]);

  if (!followups.length) return null;
  const busy = queuePending !== null || queueSubmitting;
  const controlsLocked = busy || queueEdit !== null;
  const heading = followups.length === 1 ? '下一轮已排队' : '接下来已排队 ' + followups.length + ' 条';
  return (
    <section ref={containerRef} className="composer-queue" role="region" aria-label="接下来排队的消息">
      <div className="composer-queue-head">
        <p className="composer-queue-title" role="status" aria-live="polite"><Clock3 size={14} aria-hidden="true" /><span>{heading}</span></p>
      </div>
      {queueNotice ? <p className="composer-queue-notice" role="status" aria-live="polite">{queueNotice}</p> : null}
      <ol className="composer-queue-list" tabIndex={0} aria-label={'排队消息列表，共 ' + followups.length + ' 条，按发送顺序'}>
        {followups.map((followup, index) => {
          const preview = queuedFollowupPreview(followup.text);
          const editing = queueEdit?.id === followup.id;
          const saving = editing && queuePending?.action === 'save' && queuePending.id === followup.id;
          const editText = editing && queueEdit ? queueEdit.text : '';
          const position = index + 1;
          return (
            <li className={'composer-queue-item' + (editing ? ' is-editing' : '')} key={followup.id} data-followup-id={followup.id}>
              <div className="composer-queue-item-head">
                <span className="composer-queue-position">第 {position} 条</span>
                <span className="composer-queue-count">{editing ? queuedFollowupChars(editText) + ' / ' + FOLLOWUP_MAX_CHARS : followup.characters} 个字符</span>
                {!editing ? (
                  <div className="composer-queue-actions">
                    {onMove ? (
                      <>
                        <Button variant="outline" size="sm" className="composer-queue-move composer-queue-up" data-queue-action="up" data-followup-id={followup.id} onClick={() => { moveFocusRef.current = { id: followup.id, direction: 'up' }; onMove(followup.id, 'up'); }} disabled={controlsLocked || index === 0} aria-label={'上移第 ' + position + ' 条排队消息：' + preview} title={index === 0 ? '已经是第 1 条，不能再上移。' : '与上一条交换顺序；两条仍是待发消息，不会立即发送。'}><ArrowUp size={13} aria-hidden="true" /> 上移</Button>
                        <Button variant="outline" size="sm" className="composer-queue-move composer-queue-down" data-queue-action="down" data-followup-id={followup.id} onClick={() => { moveFocusRef.current = { id: followup.id, direction: 'down' }; onMove(followup.id, 'down'); }} disabled={controlsLocked || index === followups.length - 1} aria-label={'下移第 ' + position + ' 条排队消息：' + preview} title={index === followups.length - 1 ? '已经是最后一条，不能再下移。' : '与下一条交换顺序；两条仍是待发消息，不会立即发送。'}><ArrowDown size={13} aria-hidden="true" /> 下移</Button>
                      </>
                    ) : null}
                    {onStartEdit ? <Button variant="outline" size="sm" className="composer-queue-edit" data-queue-action="edit" data-followup-id={followup.id} onClick={() => onStartEdit(followup.id)} disabled={controlsLocked} aria-label={'编辑第 ' + position + ' 条排队消息：' + preview} title="原地修改这条排队消息；保存后仍按当前顺序等待发送，不会立即调用模型。"><Pencil size={13} aria-hidden="true" /> 编辑</Button> : null}
                    <Button variant="outline" size="sm" className="composer-queue-cancel" data-queue-action="cancel" data-followup-id={followup.id} onClick={() => onCancel(followup.id)} loading={queuePending?.action === 'cancel' && queuePending.id === followup.id} disabled={controlsLocked} aria-label={'撤回第 ' + position + ' 条排队消息：' + preview} title="撤回后，这条原文会放回输入框；其他排队消息与现有草稿都会保留。"><Undo2 size={13} aria-hidden="true" /> 撤回</Button>
                  </div>
                ) : null}
              </div>
              {editing ? (
                <div className="composer-queue-edit-panel">
                  <label className="sr-only" htmlFor={'queue-edit-' + followup.id}>{'编辑第 ' + position + ' 条排队消息文字'}</label>
                  <textarea ref={editInputRef} id={'queue-edit-' + followup.id} className="composer-queue-edit-input" value={editText} onChange={e => onEditChange?.(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); if (!busy) onCancelEdit?.(); } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if (!busy) onSaveEdit?.(); } }} rows={3} readOnly={saving} disabled={queueSubmitting} aria-invalid={queueEditError ? true : undefined} aria-describedby={'queue-edit-hint-' + followup.id + (queueEditError ? ' queue-edit-error-' + followup.id : '')} />
                  {queueEditError ? <p id={'queue-edit-error-' + followup.id} className="composer-queue-edit-error" role="alert"><AlertCircle size={13} aria-hidden="true" /> <span>{queueEditError}</span></p> : null}
                  <p id={'queue-edit-hint-' + followup.id} className="composer-queue-edit-hint">Enter 换行 · Ctrl/⌘ + Enter 保存 · Esc 取消</p>
                  <div className="composer-queue-edit-actions">
                    <Button variant="primary" size="sm" className="composer-queue-save" onClick={() => { if (queueEditError) editInputRef.current?.focus({ preventScroll: true }); onSaveEdit?.(); }} loading={saving} disabled={busy && !saving} aria-label={'保存第 ' + position + ' 条排队消息的修改'}><Check size={13} aria-hidden="true" /> 保存修改</Button>
                    <Button variant="outline" size="sm" className="composer-queue-edit-cancel" onClick={onCancelEdit} disabled={busy} aria-label={'取消编辑第 ' + position + ' 条排队消息'}><X size={13} aria-hidden="true" /> 取消</Button>
                  </div>
                </div>
              ) : (
                <p className="composer-queue-text" role="group" tabIndex={0} aria-label={'第 ' + position + ' 条排队消息全文'}>{followup.text}</p>
              )}
            </li>
          );
        })}
      </ol>
      <p className="composer-queue-note">当前回合结束后，会按上面的顺序逐条自动发送，只排入文字。停止本轮不会撤回这些排队消息；每条在开始发送前都可上移、下移、编辑或单独撤回。编辑只保存文字修改，撤回的原文会放回输入框。</p>
    </section>
  );
}
