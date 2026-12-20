import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Activity, ArrowUpRight, CheckCircle2, Cpu, Database, FileText, Server, ShieldAlert, Timer } from 'lucide-react';
import { cx } from '../../components';
import { credits, duration, num, shortId } from '../../util';
import { bucketTime, bucketUnit, bytesText, fullTime, msText, pctText, statusClass, type ObservabilityOverview, type ObservabilityRoute, type RequestLogEntry } from './model';

export function HealthCard({ data }: { data: ObservabilityOverview }) {
  const ok = data.health.status === 'ok';
  const checks: { key: 'database' | 'request_log'; label: string; hint: string; icon: ReactNode }[] = [
    { key: 'database', label: '数据库探针', hint: 'SQLite 连通性与查询延迟', icon: <Database size={16} /> },
    { key: 'request_log', label: '请求日志存储', hint: '结构化 JSONL 可写性与保留策略', icon: <FileText size={16} /> },
  ];
  const configured = data.providers.filter(p => p.configured).length;
  return (
    <section className={cx('card obs-health', ok ? 'is-ok' : 'is-degraded')} aria-label="系统健康状态">
      <div className="obs-health-lead">
        <span className="obs-health-icon" aria-hidden="true">{ok ? <Activity size={23} /> : <ShieldAlert size={23} />}</span>
        <div>
          <div className="obs-eyebrow">LIVE SYSTEM HEALTH</div>
          <h2>{ok ? '系统运行正常' : '观测依赖需要关注'}</h2>
          <p>{ok ? '数据库与请求日志探针全部通过；指标直接来自真实请求日志与运行时。' : '至少一项依赖检查未通过，最新指标可能不完整，请查看右侧详情。'}</p>
        </div>
      </div>
      <div className="obs-check-grid">
        {checks.map(item => {
          const c = data.health.checks[item.key];
          const good = c.status === 'ok';
          return (
            <div className={cx('obs-check', good ? 'is-ok' : 'is-bad')} key={item.key}>
              <span className="obs-check-icon" aria-hidden="true">{item.icon}</span>
              <div className="obs-check-copy">
                <div className="obs-check-title"><span>{item.label}</span><strong>{good ? '正常' : '异常'}</strong></div>
                <p>{item.hint}</p>
                <code title={c.detail}>{c.detail}{c.latency_ms > 0 ? ' · ' + msText(c.latency_ms) : ''}</code>
              </div>
              <span className="obs-check-result" aria-hidden="true">{good ? <CheckCircle2 size={17} /> : <ShieldAlert size={17} />}</span>
            </div>
          );
        })}
      </div>
      <div className="obs-health-meta">
        <span><Server size={13} aria-hidden="true" /> 模型凭证 {configured}/{data.providers.length} 配置就绪</span>
        <span><FileText size={13} aria-hidden="true" /> 日志保留 {data.health.log_retention_days} 天</span>
        <span><span className="live-dot" aria-hidden="true" /> 每 10 秒自动采样</span>
        <span className="obs-health-scope">当前工作区 · 已认证</span>
      </div>
    </section>
  );
}

export function StatCards({ data }: { data: ObservabilityOverview }) {
  const t = data.traffic; const r = data.runtime;
  const items = [
    { label: 'API 请求总数', value: num(t.requests), unit: '次', icon: <Activity size={17} />, tone: 'green', note: '2xx ' + num(t.status_counts['2xx']) + ' · 4xx ' + num(t.status_counts['4xx']) + ' · 5xx ' + num(t.status_counts['5xx']), extra: '响应体约 ' + bytesText(t.bytes) },
    { label: '服务端错误率', value: pctText(t.error_rate_pct), unit: '', icon: <ShieldAlert size={17} />, tone: t.server_errors > 0 ? 'red' : 'blue', note: '5xx ' + num(t.server_errors) + ' · 4xx ' + num(t.client_errors) + ' 不计入错误率', extra: '仅统计 5xx 响应' },
    { label: 'P95 响应延迟', value: msText(t.p95_ms), unit: '', icon: <Timer size={17} />, tone: 'violet', note: '平均 ' + msText(t.avg_ms) + ' · P99 ' + msText(t.p99_ms) + ' · 最大 ' + msText(t.max_ms), extra: '服务端处理耗时' },
    { label: '正在运行的回合', value: num(r.turns.running), unit: '个', icon: <Cpu size={17} />, tone: r.turns.running > 0 ? 'green' : 'amber', note: '排队 ' + num(r.turns.queued) + ' · ' + num(r.sessions.running) + ' 个会话活跃', extra: '共 ' + num(r.sessions.total) + ' 个会话' },
  ];
  return (
    <div className="obs-stats" role="group" aria-label="统计窗口关键指标">
      {items.map(item => (
        <div className="obs-stat card" key={item.label}>
          <div className="obs-stat-top"><span className="obs-stat-label">{item.label}</span><span className={cx('obs-stat-icon', 'tone-' + item.tone)} aria-hidden="true">{item.icon}</span></div>
          <div className="obs-stat-value">{item.value}{item.unit ? <small>{item.unit}</small> : null}</div>
          <div className="obs-stat-note">{item.note}</div>
          <div className="obs-stat-extra">{item.extra}</div>
        </div>
      ))}
    </div>
  );
}

export function TrafficPanel({ data }: { data: ObservabilityOverview }) {
  const buckets = data.series.buckets;
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => { setHover(null); }, [data.window.minutes]);
  const max = Math.max(1, ...buckets.map(b => b.requests));
  const peakIndex = buckets.reduce((best, b, i) => b.requests > buckets[best].requests ? i : best, 0);
  const safeHover = hover !== null && hover < buckets.length ? hover : null;
  const focus = (safeHover !== null ? buckets[safeHover] : buckets[peakIndex]) || buckets[0];
  const hasRequests = data.traffic.requests > 0;
  const first = buckets[0]; const middle = buckets[Math.floor(buckets.length / 2)]; const last = buckets[buckets.length - 1];
  const chartLabel = '请求趋势柱状图：最近 ' + data.window.minutes + ' 分钟共 ' + data.traffic.requests + ' 次 API 请求，峰值桶 ' + (buckets[peakIndex]?.requests || 0) + ' 次。';
  const latencyItems = [
    { label: '平均', value: data.traffic.avg_ms }, { label: 'P50', value: data.traffic.p50_ms }, { label: 'P95', value: data.traffic.p95_ms }, { label: 'P99', value: data.traffic.p99_ms }, { label: '最大', value: data.traffic.max_ms },
  ];
  return (
    <section className="card obs-panel obs-traffic" aria-labelledby="obs-traffic-title">
      <div className="obs-panel-head">
        <div><div className="obs-eyebrow">TRAFFIC</div><h2 id="obs-traffic-title">请求趋势</h2><p>每 {bucketUnit(data.series.bucket_seconds)} 一个采样桶，以服务端请求日志为准。</p></div>
        <div className="obs-chart-legend" aria-hidden="true"><span><i className="obs-dot is-ok" />正常</span><span><i className="obs-dot is-warn" />4xx</span><span><i className="obs-dot is-error" />5xx</span></div>
      </div>
      <div className="obs-chart-readout">
        {hasRequests || safeHover !== null ? (
          <>
            <span className="obs-readout-time">{safeHover !== null ? '悬停时段' : '峰值时段'} · {bucketTime(focus.bucket, data.window.minutes)}</span>
            <strong>{num(focus.requests)} 次请求</strong>
            <span>P95 {msText(focus.p95_ms)}</span>
            {focus.server_errors > 0 ? <span className="obs-readout-bad">{focus.server_errors} 个 5xx</span> : null}
            {focus.client_errors > 0 ? <span>{focus.client_errors} 个 4xx</span> : null}
          </>
        ) : <span className="obs-readout-time">当前窗口还没有 API 请求。</span>}
      </div>
      <div className="obs-chart-box">
        <div className="obs-bars" role="img" aria-label={chartLabel} onMouseLeave={() => setHover(null)}>
          {buckets.map((b, i) => {
            const okCount = Math.max(0, b.requests - b.server_errors - b.client_errors);
            const height = b.requests > 0 ? Math.max(2.5, b.requests / max * 94) : 0;
            return (
              <div className={cx('obs-chart-col', safeHover === i && 'is-hover', b.requests === 0 && 'is-zero')} key={b.bucket} onMouseEnter={() => setHover(i)} aria-hidden="true">
                {b.requests > 0 ? <div className="obs-bar-stack" style={{ height: height + '%' }}>
                  {b.server_errors > 0 ? <span className="obs-bar-seg is-error" style={{ flexGrow: b.server_errors }} /> : null}
                  {b.client_errors > 0 ? <span className="obs-bar-seg is-warn" style={{ flexGrow: b.client_errors }} /> : null}
                  {okCount > 0 ? <span className="obs-bar-seg is-ok" style={{ flexGrow: okCount }} /> : null}
                </div> : null}
              </div>
            );
          })}
        </div>
        <div className="obs-chart-axis" aria-hidden="true"><span>{first ? bucketTime(first.bucket, data.window.minutes) : ''}</span><span>{middle ? bucketTime(middle.bucket, data.window.minutes) : ''}</span><span>{last ? bucketTime(last.bucket, data.window.minutes) : ''}</span></div>
      </div>
      <div className="obs-latency-strip">
        {latencyItems.map(item => <div className="obs-latency-item" key={item.label}><span>{item.label}</span><strong>{msText(item.value)}</strong></div>)}
      </div>
    </section>
  );
}

export function RuntimePanel({ data }: { data: ObservabilityOverview }) {
  const r = data.runtime; const w = r.webhooks; const p = data.process;
  return (
    <section className="card obs-panel obs-runtime-card" aria-labelledby="obs-runtime-title">
      <div className="obs-panel-head">
        <div><div className="obs-eyebrow">RUNTIME</div><h2 id="obs-runtime-title">运行时快照</h2><p>当前工作区 · 不含已删除的会话</p></div>
        <Link to="/sessions" className="obs-text-link">查看会话 <ArrowUpRight size={13} /></Link>
      </div>
      <div className="obs-runtime-tiles">
        <div className="obs-runtime-tile"><span className="obs-runtime-tile-label">活跃会话</span><div><strong>{num(r.sessions.running)}</strong><small>/ {num(r.sessions.total)} 个会话</small></div><p>{num(r.sessions.idle)} 空闲 · {num(r.sessions.rescheduling)} 重试中</p></div>
        <div className="obs-runtime-tile"><span className="obs-runtime-tile-label">执行中的回合</span><div><strong>{num(r.turns.running)}</strong><small>· {num(r.turns.queued)} 排队</small></div><p>运行中 / 排队</p></div>
      </div>
      <ul className="obs-runtime-facts">
        <li><div><span>24h 会话错误事件</span><strong className={r.session_errors_24h > 0 ? 'obs-bad' : ''}>{num(r.session_errors_24h)}</strong></div></li>
        <li><div><span>24h 模型用量</span><strong>{num(r.usage_24h.calls)} 次调用 <em>{credits(r.usage_24h.credits)} cr</em></strong></div></li>
        <li className="obs-runtime-multi"><div><span>Webhook 发件箱</span><strong>{num(w.pending)} 待投递 · {num(w.failed)} 失败</strong></div><p>已送达 {num(w.delivered)} · 启用端点 {num(w.enabled)}/{num(w.endpoints)} · 24h 尝试 {num(w.delivery_attempts_24h)} 次，成功 {num(w.delivery_success_24h)} 次</p></li>
      </ul>
      <div className="obs-process-line" title="Node 进程自采样，不调用任何模型提供方">
        <span><Server size={13} aria-hidden="true" /> Node {p.node_version} · PID {p.pid}</span>
        <span>运行 {duration(p.uptime_s)}</span>
        <span>RSS {bytesText(p.memory.rss_bytes)}</span>
        <span>事件循环 {Number(p.event_loop_utilization_pct).toFixed(1)}%</span>
        <span>{p.cpu_count} 核</span>
      </div>
    </section>
  );
}

export function RoutesCard({ routes }: { routes: ObservabilityRoute[] }) {
  return (
    <section className="card obs-panel obs-routes-card" aria-labelledby="obs-routes-title">
      <div className="obs-panel-head"><div><div className="obs-eyebrow">ENDPOINTS</div><h2 id="obs-routes-title">最繁忙的路由</h2><p>动态 ID 归一化为 :id，按请求数取前 10 条</p></div></div>
      {routes.length === 0 ? <div className="obs-inline-empty">这个窗口内还没有路由流量。</div> : (
        <div className="table-wrap obs-table-wrap" role="region" aria-label="最繁忙的路由表" tabIndex={0}>
          <table className="data-table obs-table">
            <thead><tr><th scope="col">接口</th><th scope="col" className="num-col">请求</th><th scope="col" className="num-col">5xx 率</th><th scope="col" className="num-col">P95</th><th scope="col" className="num-col">平均</th></tr></thead>
            <tbody>{routes.map(r => <tr key={r.method + ' ' + r.route}>
              <td><div className="obs-route-cell"><span className="obs-method">{r.method}</span><code title={r.route}>{r.route}</code></div></td>
              <td className="num-col">{num(r.requests)}</td>
              <td className={cx('num-col', r.server_errors > 0 && 'obs-bad')}>{pctText(r.error_rate_pct)}</td>
              <td className="num-col">{msText(r.p95_ms)}</td>
              <td className="num-col">{msText(r.avg_ms)}</td>
            </tr>)}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function RecentErrorsCard({ errors, total }: { errors: RequestLogEntry[]; total: number }) {
  return (
    <section className="card obs-panel obs-errors-card" aria-labelledby="obs-errors-title">
      <div className="obs-panel-head"><div><div className="obs-eyebrow">SERVER ERRORS</div><h2 id="obs-errors-title">最近 5xx 错误</h2><p>最长保留 8 条 · 在下方请求日志按 5xx 筛选可查看完整元数据</p></div></div>
      {errors.length === 0 ? <div className="obs-clear"><CheckCircle2 size={21} aria-hidden="true" /><div><b>窗口内没有服务端错误</b><span>所有已记录请求的响应状态均低于 500。</span></div></div> : (
        <>
          <ul className="obs-error-list">
            {errors.map(e => <li key={e.request_id + e.ts}>
              <span className="obs-error-icon" aria-hidden="true"><ShieldAlert size={15} /></span>
              <div className="obs-error-main">
                <div className="obs-error-title"><code>{e.error_code || e.error_type || 'server_error'}</code><span className={cx('obs-status-code', 'is-' + statusClass(e.status, e.aborted))}>{e.status}</span></div>
                <p>{e.method} <code>{e.route}</code></p>
                <time dateTime={e.ts}>{fullTime(e.ts)}</time>
              </div>
              <div className="obs-error-side"><b>{msText(e.duration_ms)}</b><span title={e.request_id}>{shortId(e.request_id)}</span></div>
            </li>)}
          </ul>
          {total > errors.length ? <p className="obs-error-more">另有 {total - errors.length} 条 5xx 未列出；可在下方请求日志按 5xx 筛选查看。</p> : null}
        </>
      )}
    </section>
  );
}
