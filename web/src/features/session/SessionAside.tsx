import { Link } from 'react-router-dom';
import { ArrowUpRight, Box, Brain, Clock, Coins, Cpu, Database, FileText, Folder, Gauge, MessageSquareText, PencilLine, RefreshCw, RotateCcw, Wrench } from 'lucide-react';
import type { ContextCheckpointView, Session } from '../../types';
import { useApp } from '../../store';
import { credits, duration, formatDateTime, tokens } from '../../util';
import { stopLabel } from './sessionModel';
import { Button } from '../../components'; import { ShieldCheck } from 'lucide-react';
import { TodoProgress } from './TodoProgress';
import type { TodoPlan } from './todoPlan';
import { budgetUsageText, summarizeBudget } from './budgetModel';
import SessionFileLinks from './SessionFileLinks';
import type { RecordedSessionFiles } from './turnFiles';
import { effortSourceText, effortValueText } from './reasoningEffortChoice';
import ContextUsageMeter from './ContextUsageMeter';

type Props = { session: Session; onReclaim: () => void; reclaiming: boolean; terminalOpen?: boolean; plan: TodoPlan | null; budgetBlockedReason: string; onOpenBudget: () => void; stepBlockedReason: string; onOpenStepLimit: () => void; stepLimitNotice: string; toolBudgetBlockedReason: string; onOpenToolBudget: () => void; toolBudgetNotice: string; effortBlockedReason: string; onOpenEffort: () => void; effortNotice: string; recordedFiles: RecordedSessionFiles; checkpoint: ContextCheckpointView | null; checkpointLoading: boolean; checkpointError: string; checkpointNotice: string; checkpointBlockedReason: string; onOpenCheckpoint: () => void; checkpointRestoring: boolean; onOpenCheckpointReset: () => void; onRestoreCheckpointReset: () => void; toolsBlockedReason: string; onOpenTools: () => void; toolsNotice: string; instructions: string; instructionBlockedReason: string; instructionNotice: string; onOpenInstructions: () => void; memoryBlockedReason: string; onOpenMemory: () => void; memoryNotice: string; confirmSaving: boolean; confirmError: string; confirmNotice: string; confirmBlockedReason: string; onToggleConfirmToolCalls: () => void };

export default function SessionAside({ session, onReclaim, reclaiming, terminalOpen = false, plan, budgetBlockedReason, onOpenBudget, stepBlockedReason, onOpenStepLimit, stepLimitNotice, toolBudgetBlockedReason, onOpenToolBudget, toolBudgetNotice, effortBlockedReason, onOpenEffort, effortNotice, recordedFiles, checkpoint, checkpointLoading, checkpointError, checkpointNotice, checkpointBlockedReason, onOpenCheckpoint, checkpointRestoring, onOpenCheckpointReset, onRestoreCheckpointReset, toolsBlockedReason, onOpenTools, toolsNotice, instructions, instructionBlockedReason, instructionNotice, onOpenInstructions, memoryBlockedReason, onOpenMemory, memoryNotice, confirmSaving, confirmError, confirmNotice, confirmBlockedReason, onToggleConfirmToolCalls }: Props) {
  const { boot } = useApp();
  const status = session.status;
  const archived = !!session.archived_at;
  const env = boot ? boot.environments.find(e => e.id === session.environment_id) : null;
  const usage = session.usage || { model_credits: 0, sandbox_runtime_credits: 0, tool_credits: {}, total_credits: 0 };
  const budget = summarizeBudget(usage.total_credits, session.budget && session.budget.max_credit_cost);
  const stop = stopLabel(session.stop_reason);
  const sandbox = session.sandbox;
  const sandboxState = sandbox?.state || 'not_started';
  const canReclaim = !archived && status === 'idle' && sandboxState === 'running' && !!sandbox?.idle_since && !terminalOpen;
  const reclaimHint = terminalOpen ? '请先关闭控制台终端，再回收沙箱。'
    : status === 'idle' && !sandbox?.idle_since ? '沙箱正在完成工作区同步，请稍后重试。'
    : canReclaim ? '只释放沙箱容器，工作区文件会保留。沙箱内的临时进程会停止；下一条消息或再次打开终端时自动恢复。'
    : '会话回合结束后才能回收空闲沙箱。';
  const sandboxLabel = archived || sandboxState === 'archived' ? '已归档'
    : sandboxState === 'deleted' ? '已删除'
    : sandboxState === 'recycled' ? '已回收 · 等待按需恢复'
    : sandboxState === 'running' ? (status === 'idle' ? (sandbox?.idle_since ? '运行中 · 空闲计时' : '运行中 · 收尾中') : '运行中 · 正在使用')
    : '尚未启动 · 首次使用时创建';
  const sandboxNote = archived || sandboxState === 'archived' ? '归档会话不会复活；已保存的工作区文件与会话记录仍被保留。'
    : sandboxState === 'recycled' ? '已释放沙箱容器；工作区文件与会话记录已保留。下一条消息或打开终端时会自动复活，并从持久工作区继续。'
    : sandboxState === 'running' ? '空闲达到设定时长后自动回收容器，权威工作区与历史记录保留；下一条消息或打开终端时自动复活。'
    : '尚未占用沙箱容器。首次发送消息或打开终端时按需创建。';
  return (
        <aside className="session-aside" aria-label="会话用量与信息">
          <TodoProgress plan={plan} />
          <section className="aside-card">
            <div className="aside-card-title"><Coins size={15} /> 用量</div>
            <div className="credit-hero"><span>累计 Credits</span><b>{credits(Number(usage.total_credits || 0))}</b></div>
            {budget.limit != null ? <div className="budget-user">
              <div className="budget-user-row"><span>预算上限</span><b>{credits(budget.limit)} credits</b></div>
              <div className={'budget-track budget-track-' + budget.status} role="progressbar" aria-label="会话预算使用进度" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(budget.clampedPercent)} aria-valuetext={budgetUsageText(budget)}><span style={{ width: budget.clampedPercent + '%' }} /></div>
              <small className={'budget-usage ' + (budget.status === 'within' ? '' : 'is-over')}>{budgetUsageText(budget)}</small>
            </div> : <div className="budget-none">未设置预算上限</div>}
            <div className="budget-edit-row">
              <Button type="button" variant="outline" size="sm" className="budget-edit-button" disabled={!!budgetBlockedReason} aria-describedby={budgetBlockedReason ? 'budget-edit-hint' : undefined} onClick={onOpenBudget}><Coins size={13} aria-hidden="true" />{budget.limit != null ? '调整预算' : '设置预算'}</Button>
              {budgetBlockedReason ? <p id="budget-edit-hint" className="budget-edit-hint">{budgetBlockedReason}</p> : null}
            </div>
            <div className="step-limit-row">
              <div className="step-limit-copy"><span>每轮步骤上限</span><b>{session.max_steps ?? session.default_max_steps ?? 12} 步</b><small>{session.max_steps_source === 'session' ? '本会话设置' : '服务器默认'}</small></div>
              <Button type="button" variant="outline" size="sm" className="step-limit-open-button" disabled={!!stepBlockedReason} aria-describedby={stepBlockedReason ? 'step-limit-hint' : undefined} onClick={onOpenStepLimit}><Gauge size={13} aria-hidden="true" />调整</Button>
            </div>
            {stepBlockedReason ? <p id="step-limit-hint" className="step-limit-hint">{stepBlockedReason}</p> : null}
            {stepLimitNotice ? <p className="step-limit-notice" role="status">{stepLimitNotice}</p> : null}
            <div className="step-limit-row tool-budget-row">
              <div className="step-limit-copy"><span>每轮工具调用上限</span><b>{session.max_tool_calls ?? session.default_max_tool_calls ?? 24} 次</b><small>{session.max_tool_calls_source === 'session' ? '本会话设置' : '服务器默认'}</small></div>
              <Button type="button" variant="outline" size="sm" className="step-limit-open-button tool-budget-open-button" disabled={!!toolBudgetBlockedReason} aria-describedby={toolBudgetBlockedReason ? 'tool-budget-hint' : undefined} onClick={onOpenToolBudget}><Wrench size={13} aria-hidden="true" />调整</Button>
            </div>
            {toolBudgetBlockedReason ? <p id="tool-budget-hint" className="step-limit-hint">{toolBudgetBlockedReason}</p> : null}
            {toolBudgetNotice ? <p className="step-limit-notice tool-budget-notice" role="status">{toolBudgetNotice}</p> : null}
            <div className="effort-row">
              <div className="effort-copy"><span>推理强度</span><b>{effortValueText(session.reasoning_effort)}</b><small>{effortSourceText(session.reasoning_effort_source)}</small></div>
              <Button type="button" variant="outline" size="sm" className="effort-open-button" disabled={!!effortBlockedReason} aria-describedby={effortBlockedReason ? 'effort-hint' : undefined} onClick={onOpenEffort}><Brain size={13} aria-hidden="true" />调整</Button>
            </div>
            {effortBlockedReason ? <p id="effort-hint" className="effort-hint">{effortBlockedReason}</p> : null}
            {effortNotice ? <p className="effort-notice" role="status">{effortNotice}</p> : null}
            <div className="kv-list">
              <div><span>模型 Credits</span><b>{credits(Number(usage.model_credits || 0))}</b></div>
              <div><span>沙箱 Credits</span><b>{credits(Number(usage.sandbox_runtime_credits || 0))}</b></div>
              <div><span>输入 tokens</span><b>{tokens(Number(session.input_tokens || 0))}</b></div>
              <div><span>输出 tokens</span><b>{tokens(Number(session.output_tokens || 0))}</b></div>
            </div>
            <Link to="/usage" className="aside-link">查看用量明细 <ArrowUpRight size={13} /></Link>
          </section>

          <section className="aside-card session-memory-card" aria-label="本会话记忆库">
            <div className="aside-card-title"><Database size={15} /> 本会话记忆库</div>
            {session.memory_store_id ? (() => { const memoryStore = boot?.memory_stores.find(store => store.id === session.memory_store_id); return <>
              <div className="session-memory-current"><b>{memoryStore?.name || '未知记忆库'}</b><small>{memoryStore ? (memoryStore.entries_count || 0) + ' 条记忆' : '当前工作区没有找到这个记忆库'}</small></div>
              <p className="aside-note">后续普通回合会读取这个记忆库，MemoryWrite 也只能修改它。绑定只影响这个会话，不修改 Agent 或其他会话。</p>
            </>; })() : <>
              <div className="session-memory-current"><b>不使用记忆库</b><small>不注入长期记忆，不提供 MemoryWrite。</small></div>
              <p className="aside-note">可以为这个会话选择已保存的记忆库，之后的模型回合会读取它。</p>
            </>}
            <Button type="button" variant="outline" size="sm" className="session-memory-open-button" disabled={!!memoryBlockedReason} aria-describedby={memoryBlockedReason ? 'session-memory-hint' : undefined} onClick={onOpenMemory}><Database size={13} aria-hidden="true" />{session.memory_store_id ? '更换记忆库' : '选择记忆库'}</Button>
            {memoryBlockedReason ? <p id="session-memory-hint" className="session-memory-hint">{memoryBlockedReason}</p> : null}
            {memoryNotice ? <p className="session-memory-notice" role="status">{memoryNotice}</p> : null}
          </section>

          <section className='aside-card session-instruction-card' aria-label='本会话补充要求'>
            <div className='aside-card-title'><MessageSquareText size={15} /> 本会话补充要求</div>
            {instructions ? <>
              <div className='session-instruction-preview' tabIndex={0} role='region' aria-label='已保存的本会话补充要求'>{instructions}</div>
              <p className='aside-note'>之后的新回合会把这段文字作为补充要求送达模型。它是提示，不是权限，也可能被忽略。</p>
            </> : <p className='aside-note'>还没有补充要求。可以记下希望这个会话之后持续遵守的偏好或工作约定。</p>}
            <Button type='button' variant='outline' size='sm' className='session-instruction-open-button' disabled={!!instructionBlockedReason} aria-describedby={instructionBlockedReason ? 'session-instruction-hint' : undefined} onClick={onOpenInstructions}><PencilLine size={13} aria-hidden='true' />{instructions ? '修改要求' : '设置要求'}</Button>
            {instructionBlockedReason ? <p id='session-instruction-hint' className='session-instruction-hint'>{instructionBlockedReason}</p> : null}
            {instructionNotice ? <p className='session-instruction-notice' role='status'>{instructionNotice}</p> : null}
          </section>
          <section className="aside-card session-tools-card" aria-label="本会话工具">
            <div className="aside-card-title"><Wrench size={15} /> 本会话工具</div>
            {(session.disabled_tools || []).length > 0 ? <div className="session-tools-disabled"><span>已暂停提供</span><div className="session-tool-chips">{(session.disabled_tools || []).map(name => <code key={name}>{name}</code>)}</div></div> : <p className="aside-note">基础工具沿用 Agent 快照。可以只为这个会话暂停不需要的工具。</p>}
            <Button type="button" variant="outline" size="sm" className="session-tools-open-button" disabled={!!toolsBlockedReason} aria-describedby={toolsBlockedReason ? 'session-tools-hint' : undefined} onClick={onOpenTools}><Wrench size={13} aria-hidden="true" />调整工具</Button>
            {toolsBlockedReason ? <p id="session-tools-hint" className="session-tools-hint">{toolsBlockedReason}</p> : null}
            {toolsNotice ? <p className="session-tools-notice" role="status">{toolsNotice}</p> : null}
          </section>

<section className="aside-card session-confirm-card" aria-label="执行前确认">
            <div className="aside-card-title"><ShieldCheck size={15} aria-hidden="true" /> 执行前确认</div>
            <div className="session-confirm-state"><span>当前<b>{session.confirm_tool_calls ? '已开启' : '未开启'}</b></span><button type="button" role="switch" aria-checked={!!session.confirm_tool_calls} aria-label="执行前确认" aria-busy={confirmSaving || undefined} aria-describedby={confirmBlockedReason ? 'session-confirm-hint' : 'session-confirm-note'} disabled={!!confirmBlockedReason || confirmSaving} className={'switch' + (session.confirm_tool_calls ? ' on' : '')} onClick={onToggleConfirmToolCalls}><span className="switch-thumb" /></button></div>
            <p id="session-confirm-note" className="aside-note">开启后，Bash 命令、Write 写文件和 Edit 改文件会在执行前暂停，等你在这个会话里决定允许或拒绝。无确认卡片的其他工具和其他会话不受影响。</p>
            {confirmBlockedReason ? <p id="session-confirm-hint" className="session-confirm-hint">{confirmBlockedReason}</p> : null}
            {confirmError ? <p className="session-confirm-error" role="alert">{confirmError}</p> : null}
            {confirmNotice ? <p className="session-confirm-notice" role="status">{confirmNotice}</p> : null}
          </section>

          <section className="aside-card checkpoint-card" aria-label="上下文检查点">
            <div className="aside-card-title"><FileText size={15} /> 上下文检查点</div>
            {checkpoint?.context_usage ? <ContextUsageMeter usage={checkpoint.context_usage} /> : null}
            {checkpointLoading && !checkpoint ? <p className="aside-note" role="status">正在读取上下文状态…</p> : null}
            {checkpoint?.checkpoint ? <>
              <div className="checkpoint-counts"><div><span>检查点已覆盖</span><b>{checkpoint.checkpoint.covered_messages} 条</b></div><div><span>之后的未覆盖记录</span><b>{checkpoint.messages_since_checkpoint} 条</b></div></div>
              <details className="checkpoint-summary-preview"><summary><FileText size={14} aria-hidden="true" /> 查看摘要</summary><div className="checkpoint-summary-text" tabIndex={0} role="region" aria-label="上下文检查点摘要">{checkpoint.checkpoint.summary}</div><p>整理于 {formatDateTime(checkpoint.checkpoint.created_at)} · {checkpoint.checkpoint.model_name} · {credits(checkpoint.checkpoint.credits)} credits</p></details>
              <p className="aside-note">摘要由模型生成，可能遗漏或误解细节。较早的原文仍完整保留；后续模型调用改为携带这份摘要与检查点之后的新消息。</p>
              <div className="checkpoint-actions">
                <Button type="button" variant="outline" size="sm" className="checkpoint-open-button" onClick={onOpenCheckpoint}>{checkpoint.messages_since_checkpoint > 0 ? '查看或更新检查点' : '管理检查点'}</Button>
                <Button type="button" variant="ghost" size="sm" className="checkpoint-reset-button" disabled={!!checkpointBlockedReason} aria-describedby={checkpointBlockedReason ? 'checkpoint-blocked-hint' : undefined} onClick={onOpenCheckpointReset}><RotateCcw size={13} aria-hidden="true" />重新开始上下文</Button>
              </div>
            </> : checkpoint?.context_reset ? <>
              <div className="checkpoint-reset-active"><RotateCcw size={13} aria-hidden="true" /><span>较早上下文已跳过</span></div>
              <div className="checkpoint-counts"><div><span>已跳过的较早记录</span><b>{checkpoint.context_reset.covered_messages} 条</b></div><div><span>之后的新消息</span><b>{checkpoint.messages_since_checkpoint} 条</b></div></div>
              <p className="aside-note">后续模型请求从重开后的新消息开始，不再携带较早的对话或图片。原文仍保留在会话中，可照常查看、搜索或复制；这次跳过不调用模型，也不收费。</p>
              <div className="checkpoint-actions">
                {checkpoint.messages_since_checkpoint > 0 ? <Button type="button" variant="outline" size="sm" className="checkpoint-open-button" disabled={!!checkpointBlockedReason} aria-describedby={checkpointBlockedReason ? 'checkpoint-blocked-hint' : undefined} onClick={onOpenCheckpoint}><FileText size={13} aria-hidden="true" />整理新消息</Button> : null}
                <Button type="button" variant="outline" size="sm" className="checkpoint-restore-button" loading={checkpointRestoring} disabled={!!checkpointBlockedReason || checkpointRestoring} aria-describedby={checkpointBlockedReason ? 'checkpoint-blocked-hint' : undefined} onClick={onRestoreCheckpointReset}><RotateCcw size={13} aria-hidden="true" />恢复完整上下文</Button>
              </div>
            </> : !checkpointLoading ? <>
              {checkpoint && checkpoint.total_messages > 0 ? <div className="checkpoint-pending-count"><span>待整理的对话记录</span><b>{checkpoint.total_messages} 条</b></div> : null}
              <p className="aside-note">长对话会让每轮模型输入越来越大。你可以手动把较早的会话整理成摘要，让后续调用继续参考；或者免费重新开始，让后续请求只携带新消息。原文始终保持不变。</p>
              <div className="checkpoint-actions">
                <Button type="button" variant="outline" size="sm" className="checkpoint-open-button" disabled={!!checkpointBlockedReason} aria-describedby={checkpointBlockedReason ? 'checkpoint-blocked-hint' : undefined} onClick={onOpenCheckpoint}><FileText size={13} aria-hidden="true" /> 生成检查点</Button>
                <Button type="button" variant="ghost" size="sm" className="checkpoint-reset-button" disabled={!!checkpointBlockedReason || !checkpoint || checkpoint.total_messages === 0} aria-describedby={checkpointBlockedReason ? 'checkpoint-blocked-hint' : (!checkpoint || checkpoint.total_messages === 0) ? 'checkpoint-reset-empty-hint' : undefined} onClick={onOpenCheckpointReset}><RotateCcw size={13} aria-hidden="true" />重新开始上下文</Button>
              </div>
              {!checkpointBlockedReason && (!checkpoint || checkpoint.total_messages === 0) ? <p id="checkpoint-reset-empty-hint" className="checkpoint-hint">还没有可以跳过的对话。先进行至少一轮对话吧。</p> : null}
            </> : null}
            {checkpointBlockedReason ? <p id="checkpoint-blocked-hint" className="checkpoint-hint">{checkpointBlockedReason}</p> : null}
            {checkpointNotice ? <p className="checkpoint-notice" role="status">{checkpointNotice}</p> : null}
            {checkpointError && !checkpointBlockedReason ? <p className="checkpoint-error" role="alert">{checkpointError}</p> : null}
          </section>

          <section className="aside-card">
            <div className="aside-card-title"><Clock size={15} /> 运行</div>
            <div className="kv-list">
              <div><span>状态</span><b>{archived ? '已归档' : status === 'idle' ? '空闲' : status === 'running' ? '运行中' : status === 'rescheduling' ? '重新调度' : status === 'terminated' ? '已终止' : status}</b></div>
              <div><span>活跃时长</span><b>{duration(Number(session.stats && session.stats.active_seconds || 0))}</b></div>
              <div><span>生命周期</span><b>{duration(Number(session.stats && session.stats.duration_seconds || 0))}</b></div>
              {stop ? <div><span>结束原因</span><b>{stop}</b></div> : null}
            </div>
            <div className="aside-note">模型按实际 token 目录成本结算，沙箱空闲时不计费。</div>
          </section>

          <section className="aside-card sandbox-lifecycle" data-sandbox-state={sandboxState} aria-label="沙箱生命周期">
            <div className="aside-card-title"><Box size={15} /> 沙箱生命周期</div>
            <div className="sandbox-state-line"><span className={'sandbox-state-dot state-' + sandboxState} aria-hidden="true" /><b>{sandboxLabel}</b></div>
            <div className="kv-list">
              {sandboxState === 'running' && sandbox?.idle_since && sandbox.idle_deadline && sandbox.idle_ttl_ms > 0 ? <div><span>最早可回收</span><b>{formatDateTime(sandbox.idle_deadline)}</b></div> : null}
              {sandbox?.idle_ttl_ms === 0 && !archived ? <div><span>空闲自动回收</span><b>已关闭</b></div> : null}
              {sandbox && sandbox.recycle_count > 0 ? <div><span>累计回收</span><b>{sandbox.recycle_count} 次</b></div> : null}
              {sandbox && sandbox.recycle_count > 0 && sandbox.recycled_at ? <div><span>最近回收</span><b>{formatDateTime(sandbox.recycled_at)}</b></div> : null}
            </div>
            <p className="aside-note">{sandboxNote}</p>
            {sandboxState === 'running' && !archived ? <div className="sandbox-reclaim">
              <Button type="button" variant="outline" size="sm" className="sandbox-reclaim-button" loading={reclaiming} disabled={!canReclaim || reclaiming} aria-describedby="sandbox-reclaim-note" onClick={onReclaim}>{!reclaiming ? <RefreshCw size={14} aria-hidden="true" /> : null}立即回收空闲沙箱</Button>
              <p id="sandbox-reclaim-note" className="sandbox-reclaim-note">{reclaimHint}</p>
            </div> : null}
          </section>

          <section className="aside-card">
            <div className="aside-card-title"><Cpu size={15} /> 执行环境</div>
            {env ? <><div className="env-title">{env.name}</div><div className="env-chips"><span>{env.cpu} CPU</span><span>{env.memory_mb} MB</span><span>{env.timeout_s}s</span><span>{env.network === 'disabled' ? '离线' : '联网'}</span></div><code className="env-image">{env.image}</code></> : <div className="aside-note">环境 ID：{session.environment_id || '—'}</div>}
            <Link to="/environments" className="aside-link">管理环境 <ArrowUpRight size={13} /></Link>
          </section>

          <section className="aside-card">
            <div className="aside-card-title"><Folder size={15} /> 工作区文件</div>
            <p className="aside-note">智能体在隔离沙箱的 /data 中创建和修改的文件会持久保存在这里，会话结束后仍然可以查看。</p>
            <SessionFileLinks sessionId={session.id} files={recordedFiles} />
            <Link to={'/files?session=' + session.id} className="btn btn-outline btn-sm aside-file-link"><Folder size={14} /> 打开文件工作区</Link>
          </section>
        </aside>
  );
}