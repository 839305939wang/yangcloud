import { Clock3, Undo2 } from 'lucide-react';
import { Button } from '../../ui';
import type { QueuedFollowup } from '../../types';
import { queuedFollowupPreview } from './queuedFollowup';

type Props = { followups: QueuedFollowup[]; cancelingId?: string | null; onCancel: (id: string) => void };

/** Visible, individually withdrawable next-turn messages held by the server, in send order.
 * They are not chat messages until the runner promotes the first one after a turn settles. */
export default function QueuedFollowupBar({ followups, cancelingId = null, onCancel }: Props) {
  if (!followups.length) return null;
  const pending = cancelingId !== null;
  const heading = followups.length === 1 ? '下一轮已排队' : '接下来已排队 ' + followups.length + ' 条';
  return (
    <section className="composer-queue" role="region" aria-label="接下来排队的消息">
      <div className="composer-queue-head">
        <p className="composer-queue-title" role="status" aria-live="polite"><Clock3 size={14} aria-hidden="true" /><span>{heading}</span></p>
      </div>
      <ol className="composer-queue-list" tabIndex={0} aria-label={'排队消息列表，共 ' + followups.length + ' 条，按发送顺序'}>
        {followups.map((followup, index) => (
          <li className="composer-queue-item" key={followup.id} data-followup-id={followup.id}>
            <div className="composer-queue-item-head">
              <span className="composer-queue-position">第 {index + 1} 条</span>
              <span className="composer-queue-count">{followup.characters} 个字符</span>
              <Button variant="outline" size="sm" className="composer-queue-cancel" onClick={() => onCancel(followup.id)} loading={cancelingId === followup.id} disabled={pending} aria-label={'撤回第 ' + (index + 1) + ' 条排队消息：' + queuedFollowupPreview(followup.text)} title="撤回后，这条原文会放回输入框；其他排队消息与现有草稿都会保留。"><Undo2 size={13} aria-hidden="true" /> 撤回</Button>
            </div>
            <p className="composer-queue-text" role="group" tabIndex={0} aria-label={'第 ' + (index + 1) + ' 条排队消息全文'}>{followup.text}</p>
          </li>
        ))}
      </ol>
      <p className="composer-queue-note">当前回合结束后，会按上面的顺序逐条自动发送，只排入文字。停止本轮不会撤回这些排队消息；每条在开始发送前都可单独撤回，撤回的原文会放回输入框。</p>
    </section>
  );
}
