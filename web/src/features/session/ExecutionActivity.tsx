import { AlertCircle, Check, ChevronDown, LoaderCircle } from 'lucide-react';
import { cx } from '../../components';
import ToolCallCard from './ToolCallCard';
import { summarizeActivity, type ActivityGroup } from './activityModel';

export default function ExecutionActivity({ group }: { group: ActivityGroup }) {
  const view = summarizeActivity(group.calls);
  const attention = view.phase === 'attention';
  return (
    <details className={cx('activity-group', 'is-' + view.phase)} open={attention || undefined}>
      <summary className="activity-summary">
        <span className="activity-status-icon" aria-hidden="true">
          {view.phase === 'running' ? <LoaderCircle size={16} className="spin" /> : attention ? <AlertCircle size={17} /> : <Check size={16} />}
        </span>
        <span className="activity-copy">
          <span className="activity-headline">{view.headline}</span>
          <span className="activity-breakdown">{view.breakdown}</span>
        </span>
        <span className="activity-toggle">执行明细<ChevronDown size={15} aria-hidden="true" /></span>
      </summary>
      <div className="activity-body">
        <p className="activity-hint">需要核对时再展开。调用参数、原始结果与错误详情仍完整保留。</p>
        <div className="activity-calls">
          {group.calls.map(call => <ToolCallCard key={call.event.id} ev={call.event} result={call.result} />)}
        </div>
      </div>
    </details>
  );
}
