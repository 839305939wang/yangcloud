import { ChevronDown, ListChecks, Terminal } from 'lucide-react';
import type { ApiEvent } from '../../types';
import { cx } from '../../components';
import { textOf, toolSummary } from './sessionModel';
import { parseTodoList, planStats } from './todoPlan';
import { TodoChecklist } from './TodoProgress';
import { REUSED_READONLY_PREFIX } from './activityModel';

// The raw operator view for one tool call. It is shown inside an expanded ExecutionActivity,
// never as an always-visible row in the conversation itself.
export default function ToolCallCard({ ev, result }: { ev: ApiEvent; result?: ApiEvent }) {
  const resultText = result ? textOf(result.content) : '';
  const isError = !!(result && result.is_error);
  const isReused = !!(result && !isError && resultText.startsWith(REUSED_READONLY_PREFIX));
  const isBudgetSkipped = ev.evaluated_permission === 'budget_skipped';
  const arg = ev.input && typeof ev.input === 'object' ? ev.input : {};
  const argKeys = Object.keys(arg);
  const todoItems = ev.name === 'TodoWrite' ? parseTodoList(ev.input) : null;
  if (todoItems && !isError) {
    const plan = planStats(todoItems);
    return (
      <details className="tool-card todo-tool-card">
        <summary className="tool-summary">
          <span className="tool-ic"><ListChecks size={15} aria-hidden="true" /></span>
          <span className="tool-name">TodoWrite</span>
          <code className="tool-cmd">{plan.done}/{plan.total} 已完成{plan.active ? ' · 1 项进行中' : ''}</code>
          <span className={cx('tool-state', !result ? 'running' : 'ok')}>{!result ? '保存中…' : '已更新'}</span>
          <ChevronDown size={15} className="tool-chevron" aria-hidden="true" />
        </summary>
        <div className="tool-body todo-tool-body">
          <div className="todo-tool-label">本次提交的完整任务清单</div>
          <TodoChecklist items={todoItems} className="todo-checklist-inline" scrollable={false} label="本次更新的任务清单" />
        </div>
      </details>
    );
  }
  return (
    <details className={cx('tool-card', isError && 'tool-error')} open={isError || undefined}>
      <summary className="tool-summary">
        <span className="tool-ic"><Terminal size={15} aria-hidden="true" /></span>
        <span className="tool-name">{ev.name}</span>
        <code className="tool-cmd" title={toolSummary(ev.name, ev.input)}>{toolSummary(ev.name, ev.input)}</code>
        <span className={cx('tool-state', !result ? 'running' : isBudgetSkipped ? 'skipped' : isError ? 'err' : isReused ? 'reused' : 'ok')}>{!result ? '运行中…' : isBudgetSkipped ? '未执行 · 超出上限' : isError ? '执行出错' : isReused ? '已复用' : '已完成'}</span>
        <ChevronDown size={15} className="tool-chevron" aria-hidden="true" />
      </summary>
      <div className="tool-body">
        <div className="tool-block-label">调用参数</div>
        {argKeys.length === 0 ? <pre className="tool-pre" tabIndex={0}>（无参数）</pre> : (
          <dl className="tool-args">
            {argKeys.map(k => <div key={k}><dt>{k}</dt><dd><pre className="tool-pre" tabIndex={0}>{typeof arg[k] === 'string' ? arg[k] : JSON.stringify(arg[k], null, 2)}</pre></dd></div>)}
          </dl>
        )}
        <div className="tool-block-label">执行结果{result ? (isError ? ' · 错误' : '') : ' · 等待中'}</div>
        <pre tabIndex={0} className={cx('tool-pre', 'tool-result', isError && 'is-error')}>{result ? resultText || '（没有输出）' : '工具正在沙箱中执行…'}</pre>
      </div>
    </details>
  );
}
