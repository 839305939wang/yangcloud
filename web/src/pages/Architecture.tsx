import { useEffect, useState } from 'react';
import { Activity, AlertCircle, AlertTriangle, Radio, RefreshCw, Timer } from 'lucide-react';
import { Button, LoadingBlock, PageHeader } from '../ui';
import { CallExplorer } from '../features/architecture/CallExplorer';
import { NodeInspector } from '../features/architecture/NodeInspector';
import { SessionTrajectories } from '../features/architecture/SessionTrajectories';
import { SignalBoard } from '../features/architecture/SignalBoard';
import { TopologyMap } from '../features/architecture/TopologyMap';
import { formatClock, formatMs } from '../features/architecture/model';
import { useArchitecture } from '../features/architecture/useArchitecture';

const WINDOWS = [ { seconds: 60, label: '1 分钟' }, { seconds: 120, label: '2 分钟' }, { seconds: 300, label: '5 分钟' }, { seconds: 900, label: '15 分钟' } ];

export function ArchitecturePage() {
  const [windowSeconds, setWindowSeconds] = useState(120);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { data, loading, refreshing, error, lastUpdatedAt, refresh } = useArchitecture(windowSeconds);
  useEffect(() => {
    if (!data) return;
    setSelectedId(previous => previous && data.nodes.some(node => node.id === previous) ? previous : data.nodes.find(node => node.id === 'orchestrator')?.id || data.nodes[0]?.id || null);
  }, [data]);

  const header = (
    <PageHeader eyebrow="OBSERVABILITY · LIVE ARCHITECTURE" title="架构透视" description="从真实运行里长出来的架构图，而不是静态部署示意。把控制台请求、编排调度、Runtime 回合、模型网关与工具执行放进同一张实时地图，沿着调用读耗时、错误、热点与会话轨迹。" actions={<>
      <span className="arch-updated">{refreshing ? '正在采样…' : lastUpdatedAt ? '最近采样 ' + formatClock(new Date(lastUpdatedAt).toISOString()) : '等待首次采样'}</span>
      <Button variant="secondary" onClick={refresh} disabled={refreshing || loading}><RefreshCw size={14} className={refreshing ? 'spin' : undefined} aria-hidden="true" />重新采样</Button>
    </>} />
  );

  if (!data) return <div className="arch-page">{header}<div className="card">{loading ? <LoadingBlock label="正在汇总真实调用，拼出当前拓扑…" /> : <div className="notice notice-error" role="alert"><AlertCircle size={16} aria-hidden="true" /><div><strong>暂时无法读取架构快照。</strong><p>{error || '请稍后重试。'}</p></div></div>}</div></div>;

  const summary = data.summary; const inventory = data.inventory;
  const configured = inventory.providers.filter(provider => provider.configured || provider.status === 'ready');
  const activeCategories = Object.values(data.categories).filter(count => count > 0).length;
  return (
    <div className="arch-page">
      {header}
      {error ? <div className="notice notice-warning" role="status"><AlertTriangle size={15} aria-hidden="true" /><div><strong>本次采样失败，下面仍是最近一次成功的快照。</strong> {error}</div></div> : null}
      <section className="arch-stats" aria-label="当前窗口关键指标">
        <article className="arch-stat" data-tone="green"><span className="arch-stat-icon"><Activity size={18} aria-hidden="true" /></span><div><span className="arch-stat-label">已观测调用</span><strong>{summary.calls}<small> 次完成</small></strong><p>成功 {summary.succeeded} · 正在执行 {summary.active} · {activeCategories} 类活动</p></div></article>
        <article className="arch-stat" data-tone="lime"><span className="arch-stat-icon"><Radio size={18} aria-hidden="true" /></span><div><span className="arch-stat-label">此刻正在执行</span><strong>{summary.active}<small> 个调用</small></strong><p>跨 {summary.sessions} 个会话 · {summary.observed_nodes} 个已观测节点</p></div></article>
        <article className="arch-stat" data-tone="red"><span className="arch-stat-icon"><AlertTriangle size={18} aria-hidden="true" /></span><div><span className="arch-stat-label">失败与取消</span><strong>{summary.errors}<small> 次错误</small></strong><p>错误率 {summary.error_rate_pct}% · 另有 {summary.cancelled} 次取消</p></div></article>
        <article className="arch-stat" data-tone="amber"><span className="arch-stat-icon"><Timer size={18} aria-hidden="true" /></span><div><span className="arch-stat-label">调用耗时</span><strong>{formatMs(summary.avg_ms)}<small> 平均</small></strong><p>P50 {formatMs(summary.p50_ms)} · P95 {formatMs(summary.p95_ms)} · 峰值 {formatMs(summary.max_ms)}</p></div></article>
      </section>
      <div className="arch-inventory-strip" role="group" aria-label="当前工作区静态盘点">
        <div><span>可用对话模型</span><strong>{inventory.available_chat_models}<small> / {inventory.catalog_models} 个目录模型</small></strong><p>仅盘点目录中的可用对话项</p></div>
        <div><span>模型服务商</span><strong>{configured.length}<small> 个已配置</small></strong><p>{configured.map(provider => provider.name).join(' · ') || '尚未配置服务商'}</p></div>
        <div><span>Runtime 工具</span><strong>{inventory.registered_tools}<small> 个已注册</small></strong><p>真实执行后才在图中出现连线</p></div>
        <div><span>观测留驻</span><strong>内存<small> · 单进程</small></strong><p>不落盘业务内容，重启后指标归零</p></div>
      </div>
      <TopologyMap nodes={data.nodes} edges={data.edges} selectedId={selectedId} onSelect={setSelectedId} windows={WINDOWS} windowSeconds={windowSeconds} onWindowChange={setWindowSeconds} />
      {data.nodes.length === 0 ? <div className="notice notice-info"><AlertCircle size={15} aria-hidden="true" /><div>这个窗口还没有任何真实调用。发起一次会话、重试或部署后，拓扑会立即出现对应节点；静态盘点始终来自当前工作区。</div></div> : (
        <div className="arch-lower-grid"><NodeInspector snapshot={data} selectedId={selectedId} onSelect={setSelectedId} /><SignalBoard snapshot={data} windowSeconds={windowSeconds} /></div>
      )}
      <SessionTrajectories snapshot={data} />
      <CallExplorer snapshot={data} />
      <footer className="arch-page-foot"><span>快照生成于 {formatClock(data.generated_at)} · 窗口 {WINDOWS.find(item => item.seconds === data.window.seconds)?.label || data.window.seconds + ' 秒'} · 每个时间桶 {data.series.bucket_seconds} 秒</span><span>只读元数据观测 · 不展示提示词、参数、返回内容或密钥 · 历史仅留驻当前进程</span></footer>
    </div>
  );
}
