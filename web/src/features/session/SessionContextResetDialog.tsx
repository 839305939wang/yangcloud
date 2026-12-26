import { AlertCircle, Info, RotateCcw } from 'lucide-react';
import type { ContextCheckpointView } from '../../types';
import { Button, Modal } from '../../components';

type Props = {
  open: boolean; view: ContextCheckpointView | null; resetting: boolean; error: string;
  onClearError: () => void; onClose: () => void; onReset: () => Promise<boolean>;
};

// Free, explicit context reset. The original transcript is never deleted; only the view sent to
// future model requests changes. The previous paid checkpoint summary is removed, not refunded.
export default function SessionContextResetDialog({ open, view, resetting, error, onClose, onReset }: Props) {
  const covered = view?.total_messages ?? 0;
  const returnFocus = () => document.querySelector<HTMLElement>('.session-aside .checkpoint-restore-button, .session-aside .checkpoint-reset-button');
  return <Modal open={open} onClose={() => { if (!resetting) onClose(); }} title='重新开始上下文？' subtitle='让之后的模型请求从新的消息开始，不删除任何会话记录。' size='sm' className='checkpoint-reset-dialog' returnFocus={returnFocus}
    footer={<><Button type='button' variant='secondary' disabled={resetting} onClick={onClose}>取消</Button><Button type='button' variant='primary' loading={resetting} disabled={resetting} className='checkpoint-reset-confirm' onClick={() => void onReset()}><RotateCcw size={14} aria-hidden='true' />确认重新开始</Button></>}>
    <div className='checkpoint-dialog-body' aria-busy={resetting}>
      <div className='checkpoint-dialog-stats'>
        <div><span>将跳过的现有记录</span><b>{covered} <small>条</small></b></div>
        <div><span>之后的模型上下文</span><b>从下一条消息开始</b></div>
      </div>
      <div className='session-budget-note'>
        <Info size={15} aria-hidden='true' /><div>
          <p><strong>原文完全保留。</strong>较早的消息、工具结果和图片仍可在会话中查看、搜索、复制或导出；它们只是不会再被放进之后的模型请求。<strong>这一步不调用模型，也不产生费用。</strong></p>
          <p>从下一轮起，模型不会收到这些较早的对话或图片；模型不应假定自己还记得它们。工作区文件、长期记忆、智能体设定、工具、模型、预算、步骤上限和本会话补充要求保持不变。</p>
          {view?.checkpoint ? <p><strong>已有检查点会被移除。</strong>它此前生成时记录的费用不会退还；摘要不会自动恢复。之后可以按需整理重新开始后的新消息，或手动恢复完整上下文。</p> : null}
        </div>
      </div>
      {error ? <div className='session-budget-error session-budget-save-error' role='alert'><AlertCircle size={14} aria-hidden='true' /><span>{error}</span></div> : null}
      {resetting ? <p className='checkpoint-working' role='status'>正在保存新的上下文起点…</p> : null}
    </div>
  </Modal>;
}
