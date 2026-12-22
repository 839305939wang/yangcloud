import { Check, ChevronDown, CircleDashed, CircleDot, ListChecks } from 'lucide-react';
import { planStats, type TodoItem, type TodoPlan, type TodoStatus } from './todoPlan';

const STATUS_LABEL: Record<TodoStatus, string> = { pending: '待办', in_progress: '进行中', completed: '已完成' };

function StatusMark({ status }: { status: TodoStatus }) {
  if (status === 'completed') return <Check size={13} aria-hidden="true" />;
  if (status === 'in_progress') return <CircleDot size={14} aria-hidden="true" />;
  return <CircleDashed size={14} aria-hidden="true" />;
}

export function TodoChecklist({ items, className = '', label = '任务清单详情', scrollable = true }: { items: TodoItem[]; className?: string; label?: string; scrollable?: boolean }) {
  return <ol className={'todo-checklist ' + className} aria-label={label} tabIndex={scrollable && items.length > 5 ? 0 : undefined}>
    {items.map((item, index) => <li className={'todo-item is-' + item.status} key={index}>
      <span className="todo-mark"><StatusMark status={item.status} /></span>
      <span className="todo-content">{item.content}</span>
      <span className="todo-status-label">{STATUS_LABEL[item.status]}</span>
    </li>)}
  </ol>;
}

export function TodoProgress({ plan }: { plan: TodoPlan | null }) {
  if (!plan) return null;
  const stats = planStats(plan.items);
  return <section className="aside-card todo-card" aria-labelledby="session-todo-title">
    <div className="aside-card-title todo-heading"><ListChecks size={15} aria-hidden="true" /><span id="session-todo-title">任务清单</span><span className="todo-heading-count">{stats.done}/{stats.total}</span></div>
    <div className="todo-progress-copy"><strong>{stats.done} <span>/ {stats.total} 已完成</span></strong><span>{stats.percent}%</span></div>
    <div className="todo-track" role="progressbar" aria-label="任务完成进度" aria-valuemin={0} aria-valuemax={stats.total} aria-valuenow={stats.done} aria-valuetext={stats.done + '/' + stats.total + ' 项已完成'}><span style={{ width: stats.percent + '%' }} /></div>
    <TodoChecklist items={plan.items} />
    <p className="todo-note">由智能体在任务中更新。这是进度清单，不会自动执行或勾选任务。</p>
  </section>;
}

// On narrow screens the sidebar moves below the fixed-height conversation. Keep a sibling
// disclosure above the timeline visible only at that breakpoint.
export function TodoCompact({ plan }: { plan: TodoPlan | null }) {
  if (!plan) return null;
  const stats = planStats(plan.items);
  return <details className="todo-compact">
    <summary><span className="todo-compact-title"><ListChecks size={15} aria-hidden="true" /> 任务清单</span><span className="todo-compact-count">{stats.done}/{stats.total} 已完成</span><span className="todo-compact-open">查看详情 <ChevronDown size={14} aria-hidden="true" /></span></summary>
    <div className="todo-compact-body">
      <div className="todo-track" role="progressbar" aria-label="任务完成进度" aria-valuemin={0} aria-valuemax={stats.total} aria-valuenow={stats.done} aria-valuetext={stats.done + '/' + stats.total + ' 项已完成'}><span style={{ width: stats.percent + '%' }} /></div>
      <TodoChecklist items={plan.items} scrollable={false} label="当前任务清单" />
    </div>
  </details>;
}
