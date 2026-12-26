import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, ArrowUpRight, BarChart3, CircleDollarSign, Coins, Cpu, Database, RefreshCw, Search, Sparkles, Timer, Zap } from 'lucide-react';
import { consoleApi, errorMessage } from '../api';
import { useApp } from '../store';
import type { PageResponse, UsageData, UsageRow } from '../types';
import { Button, EmptyState, LoadingBlock, PageHeader, Pagination, Pill, cx, useDebouncedValue, usePagedQuery } from '../components';
import { cost, credits, formatDateTime, num, tokens } from '../util';

type UsageModelRow = UsageData['by_model'][number] & { name?: string };
type UsageCategoryTone = 'green' | 'violet' | 'slate';
function usageCategoryCopy(category: string): { label: string; note: string; tone: UsageCategoryTone } {
  if (category === 'agent') return { label: 'Agent 会话', tone: 'green', note: '智能体会话与部署产生的模型调用。费用计入对应会话的 usage.total_credits 快照。' };
  if (category === 'prompt_assist') return { label: '提示词辅助', tone: 'violet', note: '在控制台独立生成的提示词。没有会话归属，不计入任何会话的用量快照。' };
  if (category === 'context_checkpoint') return { label: '上下文检查点', tone: 'slate', note: '手动整理较早对话的模型调用。费用计入对应会话的 usage.total_credits 快照，不会改写原会话记录。' };
  return { label: '其他用途', tone: 'slate', note: '账本中尚未归类的用途：' + category + '。' };
}

function StatCard({ icon, label, value, note }: { icon: any; label: string; value: string; note?: string }) {
  return <div className="usage-stat card"><div className="usage-stat-icon">{icon}</div><div className="usage-stat-label">{label}</div><div className="usage-stat-value">{value}</div>{note ? <div className="usage-stat-note">{note}</div> : null}</div>;
}

export default function UsagePage() {
  const { boot } = useApp();
  const [data, setData] = useState<UsageData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const ledgerQuery = useDebouncedValue(query.trim(), 240);
  const modelsPaged = usePagedQuery<UsageModelRow>((page, size, signal) => consoleApi<PageResponse<UsageModelRow>>('/usage/models?page=' + page + '&page_size=' + size, { signal }), [], 10);
  const ledgerPaged = usePagedQuery<UsageRow>((page, size, signal) => {
    const params = new URLSearchParams({ page: String(page), page_size: String(size) });
    if (ledgerQuery) params.set('q', ledgerQuery);
    return consoleApi<PageResponse<UsageRow>>('/usage/ledger?' + params.toString(), { signal });
  }, [ledgerQuery], 20);

  async function load(initial = false): Promise<void> {
    if (initial) setLoading(true); else setRefreshing(true);
    try { setData(await consoleApi<UsageData>('/usage')); setError(''); }
    catch (e) { setError(errorMessage(e)); }
    finally { setLoading(false); setRefreshing(false); }
  }
  useEffect(() => { void load(true); }, []);
  function refresh(): void { void load(); modelsPaged.reload(); ledgerPaged.reload(); }
  function searchLedger(value: string): void { setQuery(value); ledgerPaged.setPage(1); }

  const names = useMemo(() => Object.fromEntries((boot?.models || []).map(m => [m.model_key, m.name])), [boot]);
  const byDay = data?.by_day || [];
  const recentDays = byDay.slice(-14);
  const maxCredits = Math.max(1, ...recentDays.map(d => Number(d.credits) || 0));
  const unbilled = data ? Math.max(0, Number(data.credits || 0) - byDay.reduce((s, d) => s + Number(d.credits || 0), 0)) : 0;
  const models = modelsPaged.data;
  const ledger = ledgerPaged.data;
  const ledgerTotal = ledgerPaged.pagination?.total ?? 0;
  const categories = data?.by_category || [];

  if (loading && !data) return <div className="usage-page page"><PageHeader eyebrow="USAGE" title="用量与成本" description="查看模型调用、token 与 Credits 的本地账本。" /><div className="card"><LoadingBlock label="正在汇总用量…" /></div></div>;
  if (error && !data) return <div className="usage-page page"><PageHeader eyebrow="USAGE" title="用量与成本" /><div className="card"><EmptyState icon={<Activity size={28} />} title="用量没有加载出来" description={error} action={<Button onClick={() => void load(true)}>重试</Button>} /></div></div>;
  if (!data) return null;

  return <div className="usage-page page">
    <PageHeader eyebrow="USAGE" title="用量与成本" description="每次模型调用完成后写入的不可变账本。数据保存在本机，不依赖外部计费后台。" actions={<Button variant="secondary" loading={refreshing} onClick={refresh}><RefreshCw size={15} /> 刷新</Button>} />
    {error ? <div className="notice notice-error" role="alert"><span>用量刷新失败：{error}</span><Button variant="ghost" size="sm" onClick={refresh}>重试</Button></div> : null}
    <div className="notice usage-notice"><Coins size={17} /><span><b>Credits 口径：</b>每笔模型调用按 OpenCode Go 列表成本（USD）折算，1 credit = $0.01；DeepSeek 官方接入为目录估算价。概览页的“Credits 已用”与本页都来自这份账本，不等于服务商实际账单。会话的 <code>usage.total_credits</code> 只是该会话自己的权威快照。</span></div>

    <div className="usage-stats-grid">
      <StatCard icon={<Coins size={20} />} label="模型 Credits" value={credits(data.credits)} note={data.calls ? '来自 ' + num(data.calls) + ' 次模型调用' : '尚无模型调用'} />
      <StatCard icon={<CircleDollarSign size={20} />} label="估算列表成本" value={cost(data.cost_usd)} note={'1 credit = $0.01；按目录价折算'} />
      <StatCard icon={<Database size={20} />} label="输入 tokens" value={tokens(Number(data.input_tokens || 0))} note={data.cached_input_tokens ? '其中缓存命中 ' + tokens(Number(data.cached_input_tokens)) : '含系统提示与上下文'} />
      <StatCard icon={<Sparkles size={20} />} label="输出 tokens" value={tokens(Number(data.output_tokens || 0))} note={data.reasoning_tokens ? '其中推理 ' + tokens(Number(data.reasoning_tokens)) : '模型生成的全部输出'} />
    </div>

    <div className="usage-main-grid">
      <section className="card usage-chart-card"><div className="section-head"><div><div className="eyebrow">TREND</div><h2>最近的每日用量</h2></div><Pill tone="slate">按 UTC 日期聚合 · 最多 30 天</Pill></div>
        {recentDays.length === 0 ? <EmptyState icon={<BarChart3 size={26} />} title="还没有用量记录" description="让任意智能体完成一次对话，模型调用会出现在这里。" action={<Link className="btn btn-primary btn-sm" to="/sessions?new=1">新建会话</Link>} /> : (
          <div className="usage-chart-wrap"><div className="usage-chart">{recentDays.map(d => <div className="usage-bar-col" key={d.day} title={d.day + '：' + credits(Number(d.credits)) + ' credits · ' + num(d.calls) + ' 次'}><div className="usage-bar-track"><div className="usage-bar-fill" style={{ height: Math.max(4, Math.round(Number(d.credits) / maxCredits * 100)) + '%' }} /></div><div className="usage-bar-value">{Number(d.credits) > 0 ? Number(d.credits).toFixed(1) : ''}</div><div className="usage-bar-label">{String(d.day).slice(5)}</div></div>)}</div><div className="usage-chart-foot"><span>柱高表示模型 Credits</span><span>按日聚合最多 30 天，图表展示最近 14 天{unbilled > 0.01 ? '；另有 ' + credits(unbilled) + ' 跨期或未分组用量' : ''}</span></div></div>
        )}
      </section>
      <section className="card usage-cost-card" aria-labelledby="usage-category-title">
        <div className="eyebrow">ACCOUNTING BY PURPOSE</div><h2 id="usage-category-title">按用途核对 Credits</h2>
        <div className="usage-category-total"><div><span>账本合计</span><b>{credits(data.credits)}</b></div><span>{num(data.calls)} 次调用 · 估算 {cost(data.cost_usd)}</span></div>
        {categories.length === 0 ? <p className="aside-note">还没有可拆分的用量记录。</p> : <ul className="usage-category-list">
          {categories.map(cat => {
            const copy = usageCategoryCopy(cat.category);
            const share = Number(data.credits) > 0 ? Math.min(100, Math.max(0, Number(cat.credits || 0) / Number(data.credits) * 100)) : 0;
            return <li key={cat.category} className="usage-category-row">
              <div className="usage-category-head"><Pill tone={copy.tone}>{copy.label}</Pill><span className="usage-category-calls">{num(cat.calls)} 次调用</span><b className="usage-category-credits">{credits(Number(cat.credits || 0))} <small>Credits</small></b></div>
              <div className="usage-category-track" aria-hidden="true"><span style={{ width: share.toFixed(1) + '%' }} /></div>
              <p>{copy.note}</p>
            </li>;
          })}
        </ul>}
        <p className="usage-scope-note"><b>为什么与会话数字不同？</b> 会话页的 <code>usage.total_credits</code> 是单个会话自己的费用快照；没有会话归属的提示词辅助调用不会进入任何会话。把会话快照相加，可能低于这里的账本合计。</p>
        <p className="aside-note">账本只在真实模型调用后增加；失败的调用、重试前的空响应不产生扣费。</p>
      </section>
    </div>

    <section className="card usage-models-card"><div className="section-head"><div><div className="eyebrow">MODEL BREAKDOWN</div><h2>按模型统计</h2></div><span className="muted-text">按 Credits 从高到低</span></div>
      {modelsPaged.error ? <div className="notice notice-error" role="alert"><span>按模型统计加载失败：{modelsPaged.error}</span><Button variant="ghost" size="sm" onClick={modelsPaged.reload}>重试</Button></div> : null}
      {modelsPaged.loading && !modelsPaged.response ? <LoadingBlock label="正在读取模型用量…" /> : !modelsPaged.response && modelsPaged.error ? null : models.length === 0 ? <EmptyState icon={<Cpu size={26} />} title="暂无按模型拆分" description="完成第一次模型调用后，这里会列出每个模型的花费、调用次数与 token。" /> : (<>
        <div className={cx('table-wrap', modelsPaged.loading && 'is-loading')} role="region" aria-label="按模型用量表，可横向滚动" tabIndex={0}><table className="data-table usage-table"><thead><tr><th scope="col">模型</th><th scope="col">服务商</th><th scope="col" className="num-col">调用</th><th scope="col" className="num-col">输入 tokens</th><th scope="col" className="num-col">输出 tokens</th><th scope="col" className="num-col">Credits</th><th scope="col" className="num-col">估算成本</th></tr></thead><tbody>{models.map(m => <tr key={m.model_key}><td><div className="table-primary">{names[m.model_key] || m.name || m.model_key.split(':').pop()}</div><div className="table-secondary mono">{m.model_key}</div></td><td>{m.provider === 'deepseek' ? 'DeepSeek 官方' : 'OpenCode Go'}</td><td className="num-col">{num(m.calls)}</td><td className="num-col">{tokens(Number(m.input_tokens || 0))}</td><td className="num-col">{tokens(Number(m.output_tokens || 0))}</td><td className="num-col"><b>{credits(Number(m.credits || 0))}</b></td><td className="num-col">{cost(Number(m.cost_usd || 0))}</td></tr>)}</tbody></table></div>
        <Pagination pagination={modelsPaged.pagination} onPageChange={modelsPaged.setPage} onPageSizeChange={modelsPaged.setPageSize} pageSizeOptions={[10, 20, 50]} label="按模型统计分页" />
      </>)}
    </section>

    <section className="card usage-ledger-card"><div className="section-head"><div><div className="eyebrow">LEDGER</div><h2>调用明细</h2></div><div className="search-box"><Search size={15} /><input value={query} onChange={e => searchLedger(e.target.value)} placeholder="按会话、模型、ID 搜索…" aria-label="搜索用量明细" /></div></div>
      {ledgerPaged.error ? <div className="notice notice-error" role="alert"><span>调用明细加载失败：{ledgerPaged.error}</span><Button variant="ghost" size="sm" onClick={ledgerPaged.reload}>重试</Button></div> : null}
      {ledgerPaged.loading && !ledgerPaged.response ? <LoadingBlock label="正在读取调用明细…" /> : !ledgerPaged.response && ledgerPaged.error ? null : ledger.length === 0 ? <EmptyState icon={<Zap size={26} />} title={ledgerQuery ? '没有匹配的调用' : '还没有调用明细'} description={ledgerQuery ? '换一个关键词，或清空搜索。' : '每次真实的模型请求结束后，会分账记录 input/output token、耗时与 credits。'} /> : (<>
        <div aria-busy={ledgerPaged.loading}><div className={cx('table-wrap', ledgerPaged.loading && 'is-loading')} role="region" aria-label="调用明细表，可横向滚动" tabIndex={0}><table className="data-table ledger-table"><thead><tr><th scope="col">时间</th><th scope="col">会话 / 用途</th><th scope="col">模型</th><th scope="col" className="num-col">输入 / 输出</th><th scope="col" className="num-col">Credits</th><th scope="col" className="num-col">耗时</th></tr></thead><tbody>{ledger.map(r => <LedgerRow key={r.id} row={r} name={names[r.model_key] || r.model_name || r.model_key.split(':').pop() || r.model_key} />)}</tbody></table></div></div>
        {ledgerPaged.loading && ledgerPaged.response ? <div className="muted-text" role="status">正在更新本页明细…</div> : null}
        <Pagination pagination={ledgerPaged.pagination} onPageChange={ledgerPaged.setPage} onPageSizeChange={ledgerPaged.setPageSize} pageSizeOptions={[10, 20, 50]} label="调用明细分页" />
      </>)}
    </section>
    <p className="page-footnote">Credits 与成本是本地用量账本；实际支付取决于你为 OpenCode Go / DeepSeek 账户配置的套餐。AI 辅助生成提示词会作为独立调用记账，不计入任何会话。暂时没有单独的工具调用计费项。</p>
  </div>;
}

function LedgerRow({ row, name }: { row: UsageRow; name: string }) {
  const promptAssist = row.category === 'prompt_assist';
  const checkpoint = row.category === 'context_checkpoint';
  return <tr><td><span className="ledger-time">{formatDateTime(row.created_at)}</span></td><td>{promptAssist ? <><Pill tone="violet">提示词辅助</Pill><div className="table-secondary">独立调用 · 不计入会话</div></> : <>{row.session_id ? <Link to={'/sessions/' + row.session_id} className="table-link"><span>{row.session_title || '未命名会话'}</span><ArrowUpRight size={12} /></Link> : <span className="muted-text">—</span>}{checkpoint ? <div className="table-secondary"><Pill tone="slate">上下文检查点</Pill></div> : null}<div className="table-secondary mono">{row.session_id || '—'}</div></>}</td><td><div className="table-primary">{name}</div><div className="table-secondary mono">{row.model_key}</div></td><td className="num-col"><span>{tokens(Number(row.input_tokens || 0))} / {tokens(Number(row.output_tokens || 0))}</span>{row.cached_input_tokens ? <div className="table-secondary">缓存 {tokens(Number(row.cached_input_tokens))}</div> : null}</td><td className="num-col"><b>{credits(Number(row.credits || 0))}</b>{row.cost_usd ? <div className="table-secondary">{cost(Number(row.cost_usd))}</div> : null}</td><td className="num-col"><span className="ledger-latency"><Timer size={12} /> {row.latency_ms ? (Number(row.latency_ms) / 1000).toFixed(1) + 's' : '—'}</span></td></tr>;
}
