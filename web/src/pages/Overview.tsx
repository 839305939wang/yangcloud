import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, ArrowRight, ArrowUpRight, BookOpen, Bot, Coins, KeyRound, MessageSquareText, Plus, Sparkles, Zap } from 'lucide-react';
import { consoleApi, errorMessage } from '../api';
import { useApp } from '../store';
import type { Session, Provider, UsageData } from '../types';
import { credits, num, timeAgo, tokens } from '../util';
import { AgentGlyph, btnClass, Card, EmptyState, PageHeader, Spinner, StatusBadge } from '../components';

type Dash = {
  totals: { sessions: number; running: number; agents: number; active_seconds: number; credits: number };
  recent_sessions: Session[];
  top_models: { model_key: string; provider: string; calls: number; credits: number; input_tokens: number; output_tokens: number; name?: string }[];
  usage: Pick<UsageData, 'calls' | 'credits' | 'input_tokens' | 'output_tokens' | 'by_day' | 'by_category'>;
  providers: Provider[];
  generated_at: string;
};

function lastDays(n: number): string[] {
  const out: string[] = [];
  const d = new Date();
  const today = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  for (let i = n - 1; i >= 0; i--) out.push(new Date(today - i * 86400000).toISOString().slice(0, 10));
  return out;
}

export default function OverviewPage() {
  const { boot } = useApp();
  const [dash, setDash] = useState<Dash | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let alive = true;
    consoleApi<Dash>('/dashboard').then(d => { if (alive) setDash(d); }).catch(e => { if (alive) setErr(errorMessage(e)); });
    return () => { alive = false; };
  }, []);
  if (!boot) return null;
  const agent = boot.agents.find(a => !a.archived_at) || boot.agents[0];
  const days = lastDays(7);
  const byDay = new Map((dash?.usage.by_day || []).map(x => [x.day, x]));
  const values = days.map(day => Number(byDay.get(day)?.credits || 0));
  const max = Math.max(...values, 0.0001);
  const week = days.reduce((sum, day) => {
    const item = byDay.get(day);
    sum.calls += Number(item?.calls || 0); sum.credits += Number(item?.credits || 0); sum.input_tokens += Number(item?.input_tokens || 0); sum.output_tokens += Number(item?.output_tokens || 0);
    return sum;
  }, { calls: 0, credits: 0, input_tokens: 0, output_tokens: 0 });
  const promptAssistCredits = Number((dash?.usage.by_category || []).find(item => item.category === 'prompt_assist')?.credits || 0);
  const dayLabel = (day: string) => { const p = day.split('-'); return Number(p[1]) + '/' + Number(p[2]); };
  const connected = boot.providers.filter(p => p.configured).length;
  const focus = dash?.recent_sessions.find(s => s.status === 'running') || dash?.recent_sessions[0];

  return (
    <div className="page overview-page">
      <section className="hero">
        <div className="hero-copy">
          <div className="hero-kicker"><Sparkles size={13} /> YANGCLOUD CLOUD AGENTS</div>
          <h1>把任务交给云端，<br />把时间留给思考。</h1>
          <p>选择一个智能体，描述你要完成的事。YangCloud 会在隔离的云端环境中调用模型、运行工具，并把每一步实时呈现在你面前。</p>
          <div className="hero-actions">
            <Link to="/sessions?new=1" className={btnClass('primary', 'lg')}>开始新任务 <ArrowRight size={16} /></Link>
            <Link to="/templates" className={btnClass('secondary', 'lg')}>浏览场景模板</Link>
          </div>
          <div className="hero-meta"><span><i className="meta-dot" /> 隔离沙箱</span><span>·</span><span>SSE 实时事件</span><span>·</span><span>可续传</span></div>
        </div>
        <div className="hero-visual" aria-hidden="true">
          <div className="hero-glow" />
          <div className="hero-ring ring-one" />
          <div className="hero-ring ring-two" />
          <div className="hero-core">{agent ? <AgentGlyph icon={agent._ui?.icon} color={agent._ui?.color} size="lg" /> : <Bot size={30} />}</div>
          <div className="hero-node node-a"><TerminalMark /></div>
          <div className="hero-node node-b"><Sparkles size={17} /></div>
          <div className="hero-node node-c"><Zap size={16} /></div>
          <div className="hero-float hf-agent">
            <span className="hf-dot" />
            <div><b>{agent?.name || '全栈工程师'}</b><small>{agent?._ui?.model_name || 'DeepSeek V4.1 Flash'}</small></div>
          </div>
          <div className="hero-float hf-state"><span className="pulse-dot" />{dash ? (dash.totals.running > 0 ? dash.totals.running + ' 个任务运行中' : focus ? '当前空闲 · 可以开始新任务' : '还没有会话') : '正在载入工作区…'}</div>
          <div className="hero-float hf-cost"><span>{focus ? '最近任务' : '尚无任务'}</span><b>{credits(focus?.usage?.total_credits || 0)} <small>credits</small></b></div>
          <div className="hero-terminal"><span className="ht-prompt">$</span> yangcloud status<span className="ht-ok">✓ {connected} / {boot.providers.length} 已连接</span></div>
        </div>
      </section>

      {err ? <div className="notice notice-error">概览数据加载失败：{err}</div> : null}

      <div className="stat-grid">
        <div className="stat-card"><div className="stat-top"><span className="stat-ic ic-green"><Bot size={18} /></span><span className="stat-label">智能体</span></div><div className="stat-val">{boot.counts.agents}</div><div className="stat-hint">已配置的专属 Agent</div></div>
        <div className="stat-card"><div className="stat-top"><span className="stat-ic ic-blue"><MessageSquareText size={18} /></span><span className="stat-label">会话总数</span></div><div className="stat-val">{dash ? dash.totals.sessions : '—'}</div><div className="stat-hint">累计创建的云端会话</div></div>
        <div className="stat-card"><div className="stat-top"><span className="stat-ic ic-lime"><Activity size={18} /></span><span className="stat-label">运行中</span></div><div className="stat-val">{dash ? dash.totals.running : '—'}{dash && dash.totals.running > 0 ? <span className="live-pip">LIVE</span> : null}</div><div className="stat-hint">正在云端执行的会话</div></div>
        <div className="stat-card"><div className="stat-top"><span className="stat-ic ic-amber"><Coins size={18} /></span><span className="stat-label">Credits 已用</span></div><div className="stat-val">{credits(dash?.usage.credits)}</div><div className="stat-hint">模型账本累计 · 含提示词辅助 {credits(promptAssistCredits)} Credits</div></div>
      </div>

      <div className="overview-grid">
        <div className="overview-main">
          <Card className="panel">
            <div className="panel-head"><div><h2>最近会话</h2><p>继续未完成的思考，或者回顾 Agent 的执行过程。</p></div><Link to="/sessions" className="text-link">查看全部 <ArrowRight size={14} /></Link></div>
            {!dash ? <div className="loading-block"><Spinner /></div> : dash.recent_sessions.length === 0 ? (
              <EmptyState icon={<MessageSquareText size={26} />} title="还没有会话" description="选择一位智能体，用一句话开始你的第一个云端任务。" action={<Link to="/sessions?new=1" className={btnClass('primary', 'sm')}><Plus size={15} /> 新建会话</Link>} />
            ) : (
              <div className="recent-list">
                {dash.recent_sessions.map(s => (
                  <Link to={'/sessions/' + s.id} key={s.id} className="recent-row">
                    <AgentGlyph icon={s._ui?.icon} color={s._ui?.color} size="sm" />
                    <div className="recent-main"><div className="recent-title" title={s.title || '未命名会话'}>{s.title || '未命名会话'}</div><div className="recent-sub" title={(s.agent?.name || '') + ' · ' + (s._ui?.model_name || s.agent?.model?.id || '')}>{s.agent?.name} · {s._ui?.model_name || s.agent?.model?.id}</div></div>
                    <div className="recent-meta">
                      <div className="recent-status"><StatusBadge status={s.status} /></div>
                      <div className="recent-credit">{credits(s.usage?.total_credits)} <span>cr</span></div>
                      <div className="recent-time">{timeAgo(s.updated_at)}</div>
                      <ArrowUpRight size={15} className="recent-arrow" />
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </Card>

          <Card className="panel">
            <div className="panel-head"><div><h2>近 7 天用量</h2><p>按 UTC 日期汇总全部模型调用（含提示词辅助），单位 Credit。</p></div><Link to="/usage" className="text-link">用量明细 <ArrowRight size={14} /></Link></div>
            <div className="mini-chart">
              <div className="chart-axis"><span>{Number(max).toFixed(2)}</span><span>{Number(max / 2).toFixed(2)}</span><span>0</span></div>
              <div className="chart-bars">
                {days.map((day, i) => <div className="bar-col" key={day} title={day + ' · ' + values[i].toFixed(2) + ' credits'}><div className="bar-val">{values[i] > 0 ? Number(values[i]).toFixed(2) : ''}</div><div className="bar-track"><div className="bar-fill" style={{ height: Math.max(2, (values[i] / max) * 100) + '%' }} /></div><div className="bar-label">{dayLabel(day)}</div></div>)}
              </div>
              <div className="chart-summary"><span><b>{num(week.calls)}</b> 次模型调用</span><span><b>{tokens(week.input_tokens)}</b> 输入 tokens</span><span><b>{tokens(week.output_tokens)}</b> 输出 tokens</span><span className="chart-total"><b>{credits(week.credits)}</b> 7 天 Credits 合计</span></div>
            </div>
          </Card>
        </div>

        <div className="overview-side">
          <Card className="panel provider-panel">
            <div className="panel-head compact"><div><h2>模型服务</h2><p>{connected} / {boot.providers.length} 家服务已连接</p></div><Link to="/models" className="text-link">模型目录 <ArrowRight size={14} /></Link></div>
            <div className="provider-list">
              {boot.providers.map(p => <div key={p.id} className="provider-row"><span className={'provider-logo ' + (p.id === 'deepseek' ? 'logo-ds' : 'logo-og')}>{p.id === 'deepseek' ? 'D' : 'O'}</span><div className="provider-info"><b>{p.name}</b><small>{p.api_base?.replace('https://', '')}</small></div><span className={'provider-state ' + (p.configured ? 'ok' : 'off')}><i />{p.configured ? '已连接' : '需要密钥'}</span></div>)}
            </div>
            <div className="provider-foot"><span>{boot.models.length} 个模型已收录，含全部 OpenCode Go 目录与 DeepSeek 官方模型。</span></div>
          </Card>
          <Card className="panel quick-panel">
            <div className="panel-head compact"><div><h2>快捷开始</h2><p>常用入口，一步到达。</p></div></div>
            <div className="quick-list">
              <Link to="/templates" className="quick-row"><span className="quick-ic"><Sparkles size={17} /></span><div><b>从场景模板开始</b><small>把成熟工作流变成专属 Agent</small></div><ArrowRight size={15} /></Link>
              <Link to="/agents/new" className="quick-row"><span className="quick-ic"><Plus size={17} /></span><div><b>新建智能体</b><small>定义角色、模型与工具</small></div><ArrowRight size={15} /></Link>
              <Link to="/api-keys" className="quick-row"><span className="quick-ic"><KeyRound size={17} /></span><div><b>创建 API 密钥</b><small>从你的应用调用 Cloud API</small></div><ArrowRight size={15} /></Link>
              <Link to="/api-reference" className="quick-row"><span className="quick-ic"><BookOpen size={17} /></span><div><b>API 参考</b><small>端点、事件流与快速示例</small></div><ArrowRight size={15} /></Link>
            </div>
          </Card>
          <div className="overview-note"><Sparkles size={15} /><span>模型、会话与文件都保存在你的本地工作区。数据不会离开这台机器，除非模型请求本身。</span></div>
        </div>
      </div>
    </div>
  );
}

function TerminalMark() { return <span className="terminal-mark"><span>&gt;_</span></span>; }
