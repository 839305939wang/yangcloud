import { useRef } from 'react';
import type { RefObject } from 'react';
import { AlertCircle, Archive, Check, ImagePlus, ListPlus, RotateCw, Send, ShieldCheck, Square, X } from 'lucide-react';
import type { Session } from '../../types';
import { Button, cx } from '../../components';
import type { PendingImage } from './useSessionController';
import type { DraftStatus } from './useSessionDraft';
import SessionResponseMode from './SessionResponseMode';
import QueuedFollowupBar from './QueuedFollowupBar';
import { FOLLOWUP_QUEUE_MAX_ITEMS, sessionQueuedFollowups, type QueueEdit, type QueuePending } from './queuedFollowup';
import type { AgentResponseMode } from '../agent-editor/responseMode';

type Props = {
  session: Session; busy: boolean; cannotSend: boolean; input: string; setInput: (value: string) => void; draftStatus: DraftStatus; draftRestored: boolean;
  sending: boolean; stopping: boolean; actionError: string; reuseNotice?: string; onSend: () => void; onStop: () => void;
  pendingImages: PendingImage[]; uploadingImages: boolean; onAddImages: (files: File[]) => void; onRemoveImage: (localId: string) => void; onRetryImage: (localId: string) => void;
  modeSaving: boolean; modeError: string; onModeChange: (mode: AgentResponseMode) => void;
  webToolsSaving?: boolean; webToolsError?: string; onToggleWebTools?: () => void;
  queueSubmitting?: boolean; queuePending?: QueuePending | null; queueEdit?: QueueEdit | null; queueEditError?: string; queueNotice?: string; onQueue?: () => void; onCancelQueued?: (id: string) => void; onMoveQueued?: (id: string, direction: 'up' | 'down') => void; onStartQueueEdit?: (id: string) => void; onQueueEditChange?: (text: string) => void; onCancelQueueEdit?: () => void; onSaveQueueEdit?: () => void;
  waitingForApproval?: boolean;
  textareaRef?: RefObject<HTMLTextAreaElement | null>;
};

export default function ChatComposer({ session, busy, cannotSend, input, setInput, draftStatus, draftRestored, sending, stopping, actionError, reuseNotice, onSend, onStop, pendingImages, uploadingImages, onAddImages, onRemoveImage, onRetryImage, modeSaving, modeError, onModeChange, webToolsSaving = false, webToolsError = '', onToggleWebTools, queueSubmitting = false, queuePending = null, queueEdit = null, queueEditError = '', queueNotice = '', onQueue, onCancelQueued, onMoveQueued, onStartQueueEdit, onQueueEditChange, onCancelQueueEdit, onSaveQueueEdit, waitingForApproval = false, textareaRef }: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const archived = !!session.archived_at;
  const terminated = session.status === 'terminated';
  const modelName = session._ui?.model_name || session.agent?.model?.id || '';
  const readyCount = pendingImages.filter(p => p.status === 'ready' && p.fileId).length;
  const pickDisabled = cannotSend || busy || sending;
  const controlsBusy = pickDisabled || modeSaving || webToolsSaving;
  const webToolsHint = webToolsSaving ? '正在保存本会话联网设置…' : busy ? '本轮进行中，结束后可调整联网工具。' : sending ? '正在发送消息，请稍候再调整联网工具。' : session.archived_at ? '已归档的会话不能调整联网工具。' : session.status === 'terminated' ? '已终止的会话不能调整联网工具。' : modeSaving ? '正在保存答复方式，请稍候。' : '';
  const queued = sessionQueuedFollowups(session);
  const queueFull = queued.length >= FOLLOWUP_QUEUE_MAX_ITEMS;
  const queueBlockedReason = !busy ? '只有当前回合进行时才能排队下一轮。'
    : cannotSend ? '当前会话不能排队消息。'
    : queueSubmitting ? '正在保存排队消息…'
    : queuePending ? '正在处理排队消息，请稍候。'
    : queueEdit ? '正在编辑排队消息；请先保存或取消编辑，再排队下一条。'
    : queueFull ? '已排队 ' + queued.length + ' 条，达到上限 ' + FOLLOWUP_QUEUE_MAX_ITEMS + ' 条；请先撤回一条，或等前面的消息发送后再排队。'
    : pendingImages.length > 0 ? '排队仅支持文字；请先移除待发送图片，或等本轮结束后发送图片。'
    : uploadingImages || sending ? '正在发送消息，请稍候。'
    : !input.trim() ? '先写下要在下一轮自动发送的文字；这里只排入文字，不包含图片。'
    : '把输入框里的文字排到下一轮队列；当前回合结束后按顺序逐条自动发送，不会立即调用模型。';
  const queueDisabled = !onQueue || !busy || cannotSend || queueSubmitting || queuePending !== null || queueEdit !== null || sending || uploadingImages || queueFull || pendingImages.length > 0 || !input.trim();
  if (waitingForApproval) return (
    <div className="composer-area is-awaiting-approval">
      {actionError ? <div className="composer-error"><AlertCircle size={14} /> {actionError}</div> : null}
      <div className="composer-approval-wait">
        <span className="composer-approval-wait-icon" aria-hidden="true"><ShieldCheck size={18} /></span>
        <div className="composer-approval-wait-copy" role="status" aria-live="polite">
          <strong>等待你处理上方的工具确认</strong>
          <span>选择允许或不允许后才会继续本轮；输入草稿和待发内容都会保留。</span>
        </div>
        <Button variant="outline" size="sm" onClick={onStop} loading={stopping} disabled={stopping}><Square size={12} /> 停止本轮</Button>
      </div>
    </div>
  );
  return (
          <div className="composer-area">
            <SessionResponseMode value={session.response_mode === 'direct' ? 'direct' : session.response_mode === 'consult' ? 'consult' : 'execute'} saving={modeSaving} error={modeError} disabled={controlsBusy} onChange={onModeChange} hint={busy ? '本轮进行中，结束后可切换答复方式。' : sending ? '正在发送消息，请稍候再切换。' : webToolsSaving ? '正在保存本会话联网设置，请稍候再切换答复方式。' : undefined} webTools={onToggleWebTools ? { session: session, saving: webToolsSaving, error: webToolsError, disabled: controlsBusy, hint: webToolsHint, onToggle: onToggleWebTools } : undefined} />
          {actionError ? <div className="composer-error"><AlertCircle size={14} /> {actionError}</div> : null}
            {reuseNotice ? <div className="composer-reuse-notice" role="status" aria-live="polite"><Check size={14} aria-hidden="true" /> <span>{reuseNotice}</span></div> : null}
            {archived ? <div className="composer-locked"><Archive size={15} /> 这个会话已归档，历史记录仍然可以查看，但不能再发送消息。</div> : null}
            {terminated ? <div className="composer-locked"><AlertCircle size={15} /> 这个会话已经终止，请创建一个新会话来继续。</div> : null}
            {pendingImages.length > 0 ? (
              <div className="composer-attachments" role="list" aria-label="待发送图片">
                {pendingImages.map(item => (
                  <div className={cx('composer-attachment', 'is-' + item.status)} role="listitem" key={item.localId}>
                    <img className="composer-thumb" src={item.previewUrl} alt={'待发送图片预览：' + item.name} />
                    <div className="composer-attachment-info">
                      <span className="composer-attachment-name" title={item.name}>{item.name}</span>
                      {item.status === 'uploading' ? <span className="composer-attachment-state" role="status">上传中…</span> : item.status === 'ready' ? <span className="composer-attachment-state is-ready" role="status">已就绪</span> : <span className="composer-attachment-state is-error" role="alert">{item.error || '上传失败'}</span>}
                    </div>
                    {item.status === 'error' && item.file ? <button type="button" className="composer-attachment-btn" onClick={() => onRetryImage(item.localId)} disabled={sending || cannotSend} aria-label={'重试上传 ' + item.name} title="重试上传"><RotateCw size={13} /></button> : null}
                    <button type="button" className="composer-attachment-btn" onClick={() => onRemoveImage(item.localId)} disabled={sending || cannotSend} aria-label={'移除未发送的图片 ' + item.name} title="移除图片；尚未发送的上传会立即释放"><X size={14} /></button>
                  </div>
                ))}
              </div>
            ) : null}
            {queued.length > 0 && onCancelQueued ? <QueuedFollowupBar followups={queued} queuePending={queuePending} queueSubmitting={queueSubmitting} queueEdit={queueEdit} queueEditError={queueEditError} queueNotice={queueNotice} onCancel={onCancelQueued} onMove={onMoveQueued} onStartEdit={onStartQueueEdit} onEditChange={onQueueEditChange} onCancelEdit={onCancelQueueEdit} onSaveEdit={onSaveQueueEdit} /> : null}
            <div className={cx('composer-box', busy && 'is-busy')}>
              <textarea ref={textareaRef} className="composer-input" value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (!busy) void onSend(); } }} rows={2} disabled={cannotSend} placeholder={cannotSend ? '这个会话不能继续发送消息。' : busy ? (queueFull ? '已排满 ' + FOLLOWUP_QUEUE_MAX_ITEMS + ' 条；请先撤回任意一条，或等前面的消息发送后再写。' : queued.length ? '已排队 ' + queued.length + ' 条；可继续写一条并点「排队下一轮」，也可在原队列里编辑、调整顺序或撤回。' : '智能体正在工作… 写下一条文字，点「排队下一轮」在本轮结束后自动发送') : '告诉智能体要做什么，Enter 发送，Shift + Enter 换行；也可以只发图片…'} />
              <div className="composer-foot">
                <div className="composer-hints"><span><span className="kbd-mini">Enter</span> 发送</span><span><span className="kbd-mini">Shift</span> + <span className="kbd-mini">Enter</span> 换行</span><span className="composer-model">{modelName}</span>{readyCount > 0 ? <span className="composer-image-count">{readyCount} 张图片</span> : null}{!cannotSend && draftStatus !== 'empty' ? <span className={'composer-draft is-' + draftStatus} title="仅保存文字草稿，不会上传到服务端；图片附件不会保存。"><span className="composer-draft-dot" aria-hidden="true" />{draftStatus === 'saving' ? '正在保存草稿…' : draftStatus === 'unavailable' ? '草稿未保存，请自行记下文字' : draftRestored ? '已恢复本地草稿' : '草稿保存在此浏览器'}</span> : null}</div>
                <div className="composer-actions">
                  <input ref={fileInputRef} className="composer-file-input" type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple aria-label="选择图片文件" tabIndex={-1} disabled={pickDisabled} onChange={e => { const files = Array.from(e.currentTarget.files || []); e.currentTarget.value = ''; if (files.length) onAddImages(files); }} />
                  <Button variant="outline" size="sm" onClick={() => fileInputRef.current?.click()} disabled={pickDisabled} aria-label="添加图片" title="添加图片（PNG、JPEG、WebP、GIF；单张不超过 7.5 MiB）"><ImagePlus size={15} /> 添加图片</Button>
                  {busy && onQueue ? <Button variant="primary" size="sm" className="composer-queue-send" onClick={onQueue} loading={queueSubmitting} disabled={queueDisabled} title={queueBlockedReason} aria-label="排队下一轮"><ListPlus size={14} aria-hidden="true" /> 排队下一轮</Button> : null}
                  {busy ? <Button variant="outline" size="sm" onClick={onStop} loading={stopping} disabled={stopping}><Square size={12} /> 停止本轮</Button> : <Button variant="primary" size="sm" onClick={() => onSend()} loading={sending} disabled={cannotSend || uploadingImages || (!input.trim() && readyCount === 0)}><Send size={14} /> 发送</Button>}
                </div>
              </div>
            </div>
          </div>
  );
}
