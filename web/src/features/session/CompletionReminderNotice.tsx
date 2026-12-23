import { Bell } from 'lucide-react';
import { completionReminderDetail } from './completionReminder';

/** A persistent live region is present before a turn ends so the notice can be announced. */
export default function CompletionReminderNotice({ visible, stopReason, onView, onDismiss }: { visible: boolean; stopReason: unknown; onView: () => void; onDismiss: () => void }) {
  const detail = completionReminderDetail(stopReason);
  return <>
    <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">{visible ? '本轮已结束。' + detail : ''}</div>
    {visible ? <section className="completion-reminder" aria-label="本轮结束提醒" data-completion-reminder="finished">
      <span className="completion-reminder-icon" aria-hidden="true"><Bell size={17} /></span>
      <div className="completion-reminder-copy"><strong>本轮已结束</strong><span>{detail}</span></div>
      <div className="completion-reminder-actions">
        <button type="button" className="completion-reminder-view" onClick={onView}>查看本轮结果</button>
        <button type="button" className="completion-reminder-dismiss" onClick={onDismiss}>关闭提醒</button>
      </div>
    </section> : null}
  </>;
}
