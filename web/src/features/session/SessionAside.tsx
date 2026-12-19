import { Link } from 'react-router-dom';
import { ArrowUpRight, Clock, Coins, Cpu, Folder } from 'lucide-react';
import type { Session } from '../../types';
import { useApp } from '../../store';
import { credits, duration, tokens } from '../../util';
import { stopLabel } from './sessionModel';

export default function SessionAside({ session }: { session: Session }) {
  const { boot } = useApp();
  const status = session.status;
  const archived = !!session.archived_at;
  const env = boot ? boot.environments.find(e => e.id === session.environment_id) : null;
  const usage = session.usage || { model_credits: 0, sandbox_runtime_credits: 0, tool_credits: {}, total_credits: 0 };
  const budgetMax = session.budget && session.budget.max_credit_cost != null ? Number(session.budget.max_credit_cost) : null;
  const usedPct = budgetMax && budgetMax > 0 ? Math.min(100, (Number(usage.total_credits || 0) / budgetMax) * 100) : 0;
  const stop = stopLabel(session.stop_reason);
  return (
        <aside className="session-aside" aria-label="会话用量与信息">
          <section className="aside-card">
            <div className="aside-card-title"><Coins size={15} /> 用量</div>
            <div className="credit-hero"><span>累计 Credits</span><b>{credits(Number(usage.total_credits || 0))}</b></div>
            {budgetMax != null ? <div className="budget-user"><div className="budget-user-row"><span>预算上限</span><b>{credits(budgetMax)} credits</b></div><div className="budget-track"><span style={{ width: usedPct + '%' }} /></div><small>已使用 {usedPct.toFixed(1)}%</small></div> : <div className="budget-none">未设置预算上限</div>}
            <div className="kv-list">
              <div><span>模型 Credits</span><b>{credits(Number(usage.model_credits || 0))}</b></div>
              <div><span>沙箱 Credits</span><b>{credits(Number(usage.sandbox_runtime_credits || 0))}</b></div>
              <div><span>输入 tokens</span><b>{tokens(Number(session.input_tokens || 0))}</b></div>
              <div><span>输出 tokens</span><b>{tokens(Number(session.output_tokens || 0))}</b></div>
            </div>
            <Link to="/usage" className="aside-link">查看用量明细 <ArrowUpRight size={13} /></Link>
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

          <section className="aside-card">
            <div className="aside-card-title"><Cpu size={15} /> 执行环境</div>
            {env ? <><div className="env-title">{env.name}</div><div className="env-chips"><span>{env.cpu} CPU</span><span>{env.memory_mb} MB</span><span>{env.timeout_s}s</span><span>{env.network === 'disabled' ? '离线' : '联网'}</span></div><code className="env-image">{env.image}</code></> : <div className="aside-note">环境 ID：{session.environment_id || '—'}</div>}
            <Link to="/environments" className="aside-link">管理环境 <ArrowUpRight size={13} /></Link>
          </section>

          <section className="aside-card">
            <div className="aside-card-title"><Folder size={15} /> 工作区文件</div>
            <p className="aside-note">智能体在隔离沙箱的 /workspace 中创建和修改的文件会持久保存在这里，会话结束后仍然可以查看。</p>
            <Link to={'/files?session=' + session.id} className="btn btn-outline btn-sm aside-file-link"><Folder size={14} /> 打开文件工作区</Link>
          </section>
        </aside>
  );
}
