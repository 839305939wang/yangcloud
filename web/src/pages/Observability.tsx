import { useEffect, useState } from 'react';
import { Activity, RefreshCw } from 'lucide-react';
import { Button, EmptyState, LoadingBlock, PageHeader, cx } from '../components';
import { formatDateTime } from '../util';
import { HealthCard, RecentErrorsCard, RoutesCard, RuntimePanel, StatCards, TrafficPanel } from '../features/observability/panels';
import RequestLogExplorer from '../features/observability/RequestLogExplorer';
import { OBS_WINDOWS } from '../features/observability/model';
import { useObservabilityOverview } from '../features/observability/useObservability';

export default function ObservabilityPage() {
  const [windowMinutes, setWindowMinutes] = useState(60);
  const [tick, setTick] = useState(0);
  const overview = useObservabilityOverview(windowMinutes, tick);
  const data = overview.data;
  const busy = overview.loading || overview.refreshing;

  useEffect(() => {
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') setTick(t => t + 1); }, 10000);
    const onVisible = (): void => { if (document.visibilityState === 'visible') setTick(t => t + 1); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, []);

  function selectWindow(minutes: number): void {
    if (minutes === windowMinutes) return;
    overview.reset();
    setWindowMinutes(minutes);
  }
  function refreshNow(): void { setTick(t => t + 1); }

  return (
    <div className="page obs-page">
      <PageHeader eyebrow="Observability" title="系统可观测" description="从请求、错误到运行态和进程健康：用同一条关联 ID 看清每一次调用。" actions={
        <Button variant="secondary" onClick={refreshNow} disabled={busy} aria-label="立即刷新观测数据">
          <RefreshCw size={14} className={busy ? 'spin' : undefined} /> {overview.refreshing ? '刷新中…' : '刷新采样'}
        </Button>
      } />
      {overview.error && data ? <div className="notice notice-error obs-refresh-error" role="alert"><span>刷新失败，下面展示的是上一次成功采样。{overview.error}</span><Button variant="secondary" size="sm" onClick={refreshNow}>重试</Button></div> : null}
      {overview.loading && !data ? <LoadingBlock label="正在采样请求日志与运行时…" /> : null}
      {overview.error && !data && !overview.loading ? <EmptyState icon={<Activity size={26} />} title="暂时读不到观测数据" description={overview.error} action={<Button variant="primary" onClick={refreshNow}>重新采样</Button>} /> : null}
      {data ? (
        <>
          <HealthCard data={data} />
          <div className="obs-controlbar">
            <div className="obs-window-group" role="group" aria-label="统计窗口">
              <span className="obs-control-label">统计窗口</span>
              <div className="obs-window-buttons">{OBS_WINDOWS.map(w => <button type="button" key={w.minutes} className={cx('obs-window-btn', windowMinutes === w.minutes && 'is-active')} aria-pressed={windowMinutes === w.minutes} onClick={() => selectWindow(w.minutes)}>{w.label}</button>)}</div>
            </div>
            <div className="obs-control-meta">
              <span>最近采样 <time dateTime={data.generated_at}>{formatDateTime(data.generated_at)}</time></span>
              <span className="obs-auto-tag"><span className="live-dot" aria-hidden="true" /> 每 10 秒自动刷新</span>
            </div>
          </div>
          <StatCards data={data} />
          <div className="obs-main-grid"><TrafficPanel data={data} /><RuntimePanel data={data} /></div>
          <div className="obs-split-grid"><RoutesCard routes={data.routes} /><RecentErrorsCard errors={data.recent_errors} total={data.traffic.server_errors} /></div>
          <RequestLogExplorer refreshToken={tick} retentionDays={data.health.log_retention_days} />
          <div className="obs-footnote">
            <span>统计口径：请求日志来自服务端中间件；延迟为服务端处理耗时。</span>
            <span>错误率 = 5xx / 全部 API 请求；P95 使用最近秩分位。</span>
            <span>运行时来自工作区聚合与进程自采样，不调用模型提供方。</span>
          </div>
        </>
      ) : null}
    </div>
  );
}
