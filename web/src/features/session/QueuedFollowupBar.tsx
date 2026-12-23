import { Clock3, Undo2 } from 'lucide-react';
import { Button } from '../../ui';
import type { QueuedFollowup } from '../../types';
import { queuedFollowupPreview } from './queuedFollowup';

type Props = { followup: QueuedFollowup; canceling: boolean; onCancel: () => void };

/** A visible, withdrawable next-turn draft held by the server. It is not a chat message yet. */
export default function QueuedFollowupBar({ followup, canceling, onCancel }: Props) {
  return (
    <section className="composer-queue" role="region" aria-label="下一轮排队消息">
      <div className="composer-queue-head">
        <p className="composer-queue-title" role="status" aria-live="polite"><Clock3 size={14} aria-hidden="true" /><span>下一轮已排队</span><span className="composer-queue-count">{followup.characters} 个字符</span></p>
        <Button variant="outline" size="sm" className="composer-queue-cancel" onClick={onCancel} loading={canceling} disabled={canceling} aria-label={'撤回排队消息：' + queuedFollowupPreview(followup.text)} title="撤回后，文字会放回输入框；现有草稿会保留。"><Undo2 size={13} aria-hidden="true" /> 撤回</Button>
      </div>
      <p className="composer-queue-text" tabIndex={0} aria-label="排队消息全文">{followup.text}</p>
      <p className="composer-queue-note">当前回合结束后自动作为新消息发送，只排入文字。停止本轮不会撤回这条排队消息；可在发送前点“撤回”。</p>
    </section>
  );
}
