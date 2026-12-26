import { useEffect, useState } from 'react';
import { AlertCircle, Coins, FileText, Info } from 'lucide-react';
import type { ContextCheckpointView, Session } from '../../types';
import { credits } from '../../util';
import { Button, ConfirmModal, Modal } from '../../components';

type Props = {
  open: boolean; view: ContextCheckpointView | null; session: Session; generating: boolean; clearing: boolean; error: string; blockedReason: string;
  onClose: () => void; onGenerate: () => Promise<boolean>; onClear: () => Promise<boolean>;
};

// An explicit, one-call action: the user chooses when to replace the older-message prefix
// sent to future model steps. Original records stay untouched and this is never automatic.
export default function SessionContextCheckpointDialog({ open, view, session, generating, clearing, error, blockedReason, onClose, onGenerate, onClear }: Props) {
  const [confirmClear, setConfirmClear] = useState(false);
  useEffect(() => { if (!open) setConfirmClear(false); }, [open]);
  const working = generating || clearing;
  const existing = view?.checkpoint || null;
  const coveredNow = view?.messages_since_checkpoint ?? 0;
  const resetActive = !existing && !!view?.context_reset;
  const nothingToDo = view ? (existing ? coveredNow === 0 : resetActive ? coveredNow === 0 : view.total_messages === 0) : true;
  const generateDisabled = working || !!blockedReason || nothingToDo;
  const generateReason = blockedReason || (view === null ? '正在读取上下文状态。' : existing && nothingToDo ? '当前检查点已经覆盖全部消息，没有新的记录需要整理。' : resetActive && nothingToDo ? '重新开始上下文后还没有新消息。先发送新消息，再按需整理。' : !existing && nothingToDo ? '还没有可以整理的会话记录。' : '');
  const doClear = async () => { await onClear(); setConfirmClear(false); };
  // The empty-state and saved-state triggers are different DOM nodes. If the
  // opener is replaced while this dialog closes, Modal falls back to this
  // lookup (in a rAF, after commit) instead of dropping focus on <body>.
  const returnFocus = () => document.querySelector<HTMLElement>('.session-aside .checkpoint-open-button');
  return <>
    <Modal open={open} onClose={() => { if (!working) onClose(); }} title={existing ? '更新上下文检查点' : '生成上下文检查点'} subtitle={resetActive ? '把重新开始之后的新消息整理成摘要，让后续模型调用继续参考。' : '把较早的对话整理成摘要，让后续模型调用继续参考。'} size='md' className='checkpoint-dialog' returnFocus={returnFocus}
      footer={<><Button type='button' variant='ghost' size='sm' className='checkpoint-clear-button' disabled={working || !existing} onClick={() => setConfirmClear(true)}>清除检查点</Button><Button type='button' variant='secondary' disabled={working} onClick={onClose}>取消</Button><Button type='button' variant='primary' loading={generating} disabled={generateDisabled} onClick={() => void onGenerate()}>{existing ? '确认更新检查点' : '确认生成检查点'}</Button></>}>
      <div className='checkpoint-dialog-body' aria-busy={working}>
        <div className='checkpoint-dialog-stats'>
          {resetActive ? <div><span>较早跳过的记录</span><b>{view?.context_reset?.covered_messages ?? 0} <small>条</small></b></div> : <div><span>{existing ? '检查点已覆盖' : '当前会话记录'}</span><b>{existing ? existing.covered_messages : (view?.total_messages ?? 0)} <small>条</small></b></div>}
          <div><span>{existing ? '本次新增整理' : resetActive ? '本次新增整理' : '本次整理范围'}</span><b>{existing || resetActive ? coveredNow : (view?.total_messages ?? 0)} <small>条</small></b></div>
        </div>
        <div className='checkpoint-paying'><Coins size={16} aria-hidden='true' /><p>本次会用当前会话模型 <strong>{session._ui?.model_name || session.model || '当前模型'}</strong> 发起 <strong>1 次模型调用</strong>。费用按实际 token 计入本会话用量，无法事先精确报价；只有成功生成后才记入。</p></div>
        <div className='session-budget-note'>
          <Info size={15} aria-hidden='true' /><div>
            <p><strong>只影响之后发送给模型的内容。</strong>较早的消息仍留在会话中，可以照常查看、搜索、复制和导出；不会删除或改写原文或工具记录。</p>
            {resetActive ? <p><strong>你已重新开始上下文。</strong>新检查点只整理重新开始后的新消息，不会把已跳过的较早记录或旧摘要重新带回模型请求。</p> : null}
            <p>从下一轮起，模型会收到这份摘要，加上检查点之后的新消息。摘要由模型生成，可能遗漏或误解细节；执行关键操作前仍应核对原始会话与工具结果。</p>
            <p>会话预算会在调用前检查；它是软上限，本次正在进行的调用仍可能让总费用略超。清除检查点后，之后会重新发送完整会话记录。</p>
          </div>
        </div>
        {existing ? <details className='checkpoint-summary-preview'><summary><FileText size={14} aria-hidden='true' /> 查看当前摘要</summary><div className='checkpoint-summary-text' tabIndex={0} role='region' aria-label='当前上下文检查点摘要'>{existing.summary}</div><p>上次整理于 {existing.created_at} · {existing.model_name} · {credits(existing.credits)} credits</p></details> : null}
        {generateReason ? <p className='checkpoint-dialog-reason' role='note'>{generateReason}</p> : null}
        {error ? <div className='session-budget-error session-budget-save-error' role='alert'><AlertCircle size={14} aria-hidden='true' /><span>{error}</span></div> : null}
        {generating ? <p className='checkpoint-working' role='status'>正在整理较早的消息，请保持页面打开。通常需要几十秒，最长约 2 分钟。</p> : null}
      </div>
    </Modal>
    <ConfirmModal open={open && confirmClear} onClose={() => { if (!clearing) setConfirmClear(false); }} onConfirm={() => void doClear()} title='清除上下文检查点？' description='清除后，之后每一轮模型调用会重新携带完整会话记录。原始消息、工具结果与已产生的费用不会被删除；这份摘要也会被移除。' confirmLabel='确认清除检查点' danger loading={clearing} />
  </>;
}
