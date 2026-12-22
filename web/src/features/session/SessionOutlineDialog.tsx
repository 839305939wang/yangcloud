import { ArrowUpRight, List, MessageSquareText } from 'lucide-react';
import { Button, Modal } from '../../components';
import { outlineEntryLabel, outlineTargetId, type OutlineEntry } from './conversationOutline';

type Props = { open: boolean; entries: OutlineEntry[]; hasMore: boolean; onClose: () => void; onJump: (eventId: string) => void };

export default function SessionOutlineDialog({ open, entries, hasMore, onClose, onJump }: Props) {
  return <Modal open={open} onClose={onClose} title="问答目录" size="md" className="session-outline-dialog"
    subtitle="按提问顺序定位这段会话中已加载的回答；点选后回到对应消息。"
    footer={<Button type="button" variant="secondary" onClick={onClose}>关闭</Button>} >
    {hasMore ? <p className="outline-caveat" role="note">当前仅列出已加载的最近消息。加载更早历史后，目录会一并补全。</p> : null}
    <ol className="outline-list" aria-label="已加载的问答">
      {entries.map(entry => {
        const target = outlineTargetId(entry);
        return <li className="outline-row" key={entry.key}>
          <button type="button" className="outline-entry" onClick={() => onJump(target)} aria-label={outlineEntryLabel(entry)}>
            <span className="outline-number" aria-hidden="true">{String(entry.position).padStart(2, '0')}</span>
            <span className="outline-copy">
              {entry.questionId ? <span className="outline-question"><span className="outline-role">问</span><span>{entry.question}</span></span> : <span className="outline-missing">更早的提问未加载</span>}
              {entry.answerId ? <span className="outline-answer"><span className="outline-role is-answer">答</span><span>{entry.answer}</span></span> : <span className="outline-pending"><MessageSquareText size={13} aria-hidden="true" /> 暂无文字回答</span>}
            </span>
            <ArrowUpRight className="outline-go" size={16} aria-hidden="true" />
          </button>
        </li>;
      })}
    </ol>
    <div className="outline-footnote"><List size={13} aria-hidden="true" /> 目录只显示提问与可读回答，不包含工具、思考、草稿或已隐藏的异常输出。</div>
  </Modal>;
}
