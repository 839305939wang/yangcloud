import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, BrainCircuit, Check, CheckCircle2, Cpu, Eye, RefreshCw, Search, ShieldAlert, Sparkles, Wrench } from 'lucide-react';
import { consoleApi, errorMessage } from '../api';
import { useApp } from '../store';
import type { ModelInfo, Provider } from '../types';
import { Button, EmptyState, PageHeader, Pagination, Pill, clientPage, cx } from '../components';
import { formatDateTime, num } from '../util';

type ModelsResponse = { models: ModelInfo[]; refreshed_at: number | string; live: boolean; note: string; providers: Provider[] };
type Filter = 'all' | 'available' | 'policy_restricted' | 'other';

function contextLabel(n?: number): string { if (!n) return '—'; if (n >= 1048576) return (n / 1048576).toFixed(0) + 'M'; if (n >= 1024) return Math.round(n / 1024) + 'K'; return String(n); }
function priceLabel(n?: number | null): string { if (n === undefined || n === null) return '—'; return n === 0 ? '免费' : '$' + Number(n).toFixed(2); }
function availabilityLabel(m: ModelInfo): string { if (m.type !== 'chat') return '非对话模型'; if (m.availability === 'available') return '可用于智能体'; if (m.availability === 'policy_restricted') return '策略受限'; return '未验证'; }
function availabilityTone(m: ModelInfo): 'green' | 'amber' | 'slate' { if (m.type !== 'chat') return 'slate'; if (m.availability === 'available') return 'green'; if (m.availability === 'policy_restricted') return 'amber'; return 'slate'; }
function kindLabel(m: ModelInfo): string { if (m.type === 'chat') return '对话'; if (m.type === 'embedding') return '向量'; if (m.type === 'decision') return '决策'; return m.type || '未知'; }

export default function ModelsPage() {
  const { boot, refreshBoot, toast } = useApp();
  const [live, setLive] = useState<ModelsResponse | null>(null);
  const [provider, setProvider] = useState('all');
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  useEffect(() => { if (!boot) return; setLive({ models: boot.models, refreshed_at: boot.models_meta.refreshed_at, live: boot.models_meta.live, note: boot.models_meta.note, providers: boot.providers }); }, [boot]);

  const models = live?.models || boot?.models || [];
  const providers = live?.providers || boot?.providers || [];
  const providerNames = useMemo(() => Object.fromEntries(providers.map(p => [p.id, p.name])), [providers]);
  const counts = useMemo(() => ({ all: models.length, available: models.filter(m => m.type === 'chat' && m.availability === 'available').length, restricted: models.filter(m => m.availability === 'policy_restricted').length, other: models.filter(m => m.type !== 'chat').length }), [models]);
  const visible = useMemo(() => models.filter(m => {
    if (provider !== 'all' && m.provider !== provider) return false;
    if (filter === 'available' && !(m.type === 'chat' && m.availability === 'available')) return false;
    if (filter === 'policy_restricted' && m.availability !== 'policy_restricted') return false;
    if (filter === 'other' && m.type === 'chat') return false;
    if (query.trim()) { const q = query.trim().toLowerCase(); return (m.name + ' ' + m.model_key + ' ' + (m.family || '') + ' ' + (m.description || '')).toLowerCase().includes(q); }
    return true;
  }), [models, provider, filter, query]);
  const visiblePage = clientPage(visible, page, pageSize);
  function chooseProvider(next: string): void { setProvider(next); setPage(1); }
  function chooseFilter(next: Filter): void { setFilter(next); setPage(1); }
  function chooseQuery(next: string): void { setQuery(next); setPage(1); }

  async function refresh() {
    setRefreshing(true);
    try { const res = await consoleApi<ModelsResponse>('/models/refresh', { method: 'POST' }); setLive(res); chooseProvider('all'); toast('模型目录已刷新'); await refreshBoot(); }
    catch (e) { toast('刷新失败：' + errorMessage(e), 'error'); }
    finally { setRefreshing(false); }
  }

  return (
    <div className="models-page page">
      <PageHeader eyebrow="MODELS" title="模型" description="你的模型目录，来自服务端实时获取的 OpenCode Go 目录与 DeepSeek 官方接入。智能体可按模型能力、成本和任务需要自由选择。" actions={<Button variant="secondary" loading={refreshing} onClick={() => void refresh()}><RefreshCw size={15} /> 刷新模型目录</Button>} />
      <div className="provider-grid">
        {providers.map(p => <div className="provider-card card" key={p.id}><div className="provider-icon"><Cpu size={20} /></div><div className="provider-copy"><div className="provider-title">{p.name}<Pill tone={p.configured ? 'green' : 'amber'}>{p.configured ? '已连接' : '未配置凭据'}</Pill></div><div className="provider-description">{p.description}</div><code className="provider-base">{p.api_base}</code></div><div className="provider-count"><b>{models.filter(m => m.provider === p.id).length}</b><span>个模型</span></div></div>)}
      </div>

      <div className="model-summary-row">
        <button type="button" className={cx('model-summary', filter === 'all' && 'active')} onClick={() => chooseFilter('all')}><span className="model-summary-num">{counts.all}</span><span>目录总量</span></button>
        <button type="button" className={cx('model-summary', filter === 'available' && 'active')} onClick={() => chooseFilter('available')}><span className="model-summary-num green">{counts.available}</span><span>可用于智能体</span></button>
        <button type="button" className={cx('model-summary', filter === 'policy_restricted' && 'active')} onClick={() => chooseFilter('policy_restricted')}><span className="model-summary-num amber">{counts.restricted}</span><span>策略受限</span></button>
        <button type="button" className={cx('model-summary', filter === 'other' && 'active')} onClick={() => chooseFilter('other')}><span className="model-summary-num muted">{counts.other}</span><span>向量 / 决策</span></button>
      </div>

      <div className="model-toolbar card">
        <div className="segmented" role="tablist" aria-label="按服务商筛选">{(['all', ...providers.map(p => p.id)] as string[]).map(id => <button key={id} type="button" role="tab" aria-selected={provider === id} className={cx(provider === id && 'active')} onClick={() => chooseProvider(id)}>{id === 'all' ? '全部服务商' : (providerNames[id] || id)}</button>)}</div>
        <div className="search-box"><Search size={15} /><input value={query} onChange={e => chooseQuery(e.target.value)} placeholder="搜索模型名称、ID 或能力…" aria-label="搜索模型" /></div>
        <div className="model-meta">{live?.live ? <Pill tone="green">实时目录</Pill> : <Pill tone="slate">内置快照</Pill>}<span>{live?.refreshed_at ? '刷新于 ' + formatDateTime(typeof live.refreshed_at === 'number' ? new Date(live.refreshed_at).toISOString() : live.refreshed_at) : ''}</span></div>
      </div>
      {live?.note ? <div className="model-note">{live.note}</div> : null}

      {visible.length === 0 ? <div className="card"><EmptyState icon={<Search size={28} />} title="没有匹配的模型" description="换一个服务商或搜索词。也可以点击「刷新模型目录」重新获取。" action={<Button onClick={() => { setQuery(''); setFilter('all'); setProvider('all'); setPage(1); }}>清除筛选</Button>} /></div> : (
        <><div className="model-list card">
          <div className="model-list-head"><span>模型</span><span>类型</span><span>上下文</span><span>输入 / 输出 · 每百万 tokens</span><span>状态</span></div>
          {visiblePage.items.map(m => {
            const chat = m.type === 'chat'; const open = expanded === m.model_key;
            return <div className={cx('model-item', open && 'open')} key={m.model_key}>
              <button type="button" className="model-row" onClick={() => setExpanded(open ? null : m.model_key)} aria-expanded={open}>
                <div className="model-identity"><div className="model-mark">{chat ? <Sparkles size={16} /> : <Cpu size={16} />}</div><div><div className="model-name">{m.name}{m.featured ? <Sparkles size={13} className="model-featured" /> : null}</div><div className="model-id">{m.model_key}</div></div></div>
                <div><Pill tone={chat ? 'blue' : 'slate'}>{kindLabel(m)}</Pill></div>
                <div className="model-context">{m.context_window ? contextLabel(m.context_window) : '—'}{m.max_output ? <small>输出 {contextLabel(m.max_output)}</small> : null}</div>
                <div className="model-price">{priceLabel(m.pricing?.input_per_m)} <span>/</span> {priceLabel(m.pricing?.output_per_m)}{m.pricing_estimated ? <small>估算 · {m.pricing?.currency || 'USD'}</small> : <small>{m.pricing?.currency || 'USD'}</small>}</div>
                <div className="model-status"><Pill tone={availabilityTone(m)}>{availabilityLabel(m)}</Pill></div>
              </button>
              {open ? <div className="model-expand"><div className="model-expand-grid">
                <div><span className="detail-label">模型 ID</span><code>{m.id}</code></div><div><span className="detail-label">所属系列</span><span>{m.family || '—'}</span></div><div><span className="detail-label">工具调用</span><span>{m.tools ? '支持' : '不支持'}</span></div><div><span className="detail-label">推理能力</span><span>{m.reasoning ? '支持' : '不支持'}{m.effort?.length ? ' · ' + m.effort.join(' / ') : ''}</span></div><div><span className="detail-label">上下文窗口</span><span>{m.context_window ? num(m.context_window) + ' tokens' : '—'}</span></div><div><span className="detail-label">最大输出</span><span>{m.max_output ? num(m.max_output) + ' tokens' : '—'}</span></div><div><span className="detail-label">缓存输入价格</span><span>{priceLabel(m.pricing?.cached_input_per_m)} / 百万 tokens</span></div><div><span className="detail-label">推荐 API</span><span>{m.recommended_api || 'OpenAI Chat Completions 兼容'}</span></div></div>
                {m.description ? <p className="model-description">{m.description}</p> : null}
                {m.availability_detail ? <div className="notice notice-warning"><AlertTriangle size={16} /><span>{m.availability_detail}</span></div> : null}
                {m.type !== 'chat' ? <div className="notice"><span>{kindLabel(m)}类型的模型不会出现在 Agent 模型选择器中。</span></div> : m.availability === 'available' ? <div className="notice notice-success"><CheckCircle2 size={16} /><span>可用于 Agent 与 Session；实际调用会消耗 OpenCode Go 或 DeepSeek 账户配额。</span></div> : <div className="notice notice-warning"><ShieldAlert size={16} /><span>暂时不能用于 Agent。详情见上方说明。</span></div>}
              </div> : null}
            </div>;
          })}
        </div><Pagination pagination={visiblePage.pagination} onPageChange={setPage} onPageSizeChange={setPageSize} label="模型目录分页" /></>
      )}
      <p className="page-footnote">价格为目录返回的 USD 列表价估算；实际计费与抵扣以模型服务商账单为准。Credits 换算：1 credit = $0.01 列表成本。</p>
    </div>
  );
}
