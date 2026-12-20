import type { ReactNode } from 'react';
import { Activity, Cloud, Cpu, Wrench } from 'lucide-react';
import { CATEGORY_ORDER, formatClock, formatCredits, formatMs, type ArchitectureRank, type ArchitectureSnapshot } from './model';

function RankColumn({ title, icon, items, credits, empty }: { title: string; icon: ReactNode; items: ArchitectureRank[]; credits: boolean; empty: string }) {
  const max = Math.max(1, ...items.map(item => item.calls));
  return (
    <section className="arch-rank-group" aria-label={title + '调用排名'}>
      <h4>{icon}{title}<span>{items.length}</span></h4>
      {items.length === 0 ? <p className="arch-empty-line">{empty}</p> : (
        <ol className="arch-rank-list">
          {items.map((item, index) => (
            <li key={item.key}>
              <div className="arch-rank-line"><span className="arch-rank-index" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span><span className="arch-rank-key" title={item.key}>{item.key}</span><span className="arch-rank-value">{item.calls} 次{credits ? <small>{formatCredits(item.credits)}</small> : null}</span></div>
              <div className="arch-rank-track" aria-hidden="true"><i style={{ width: Math.max(4, item.calls / max * 100) + '%' }} /></div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export function SignalBoard({ snapshot, windowSeconds }: { snapshot: ArchitectureSnapshot; windowSeconds: number }) {
  const buckets = snapshot.series.buckets;
  const maxCalls = Math.max(1, ...buckets.map(bucket => bucket.calls));
  const peak = buckets.reduce((best, bucket) => bucket.calls > best.calls ? bucket : best, buckets[0] || { calls: 0, from: snapshot.window.from, to: snapshot.window.to, errors: 0, cancelled: 0 });
  return (
    <section className="arch-panel arch-signal" aria-labelledby="arch-signal-title">
      <header className="arch-panel-head">
        <div><span className="arch-eyebrow"><Activity size={12} aria-hidden="true" /> 调用节律</span><h2 id="arch-signal-title">流量脉冲与热点</h2></div>
        <span className="arch-bucket-note">每 {snapshot.series.bucket_seconds} 秒一柱 · 峰值 {peak.calls} 次</span>
      </header>
      <div className="arch-pulse">
        <div className="arch-pulse-plot" role="img" aria-label={`最近 ${windowSeconds} 秒调用节律：峰值时间桶 ${formatClock(peak.from)} 至 ${formatClock(peak.to)}，完成 ${peak.calls} 次；总计完成 ${snapshot.summary.calls} 次，错误 ${snapshot.summary.errors} 次，取消 ${snapshot.summary.cancelled} 次。`}>
          {buckets.map(bucket => { const height = bucket.calls ? Math.max(5, bucket.calls / maxCalls * 100) : 1.5; return (
            <span key={bucket.from} className={'arch-pulse-col' + (bucket.calls === 0 ? ' is-quiet' : '')} title={`${formatClock(bucket.from)}–${formatClock(bucket.to)} · ${bucket.calls} 次完成 · 平均 ${formatMs(bucket.avg_ms)} · ${bucket.errors} 错误 · ${bucket.cancelled} 取消`}>
              <span className="arch-pulse-bar" style={{ height: height + '%' }}>
                {bucket.errors > 0 ? <i className="arch-pulse-errors" style={{ height: (bucket.errors / bucket.calls * 100) + '%' }} /> : null}
                {bucket.cancelled > 0 ? <i className="arch-pulse-cancelled" style={{ height: (bucket.cancelled / bucket.calls * 100) + '%', bottom: (bucket.errors / bucket.calls * 100) + '%' }} /> : null}
              </span>
            </span>
          ); })}
        </div>
        <div className="arch-pulse-axis" aria-hidden="true"><span>{formatClock(snapshot.window.from)}</span><span>{formatClock(snapshot.window.to)}</span></div>
        <div className="arch-pulse-foot">
          <span className="arch-pulse-legend"><i />完成<i className="is-error" />错误<i className="is-cancel" />取消</span>
          <span>{CATEGORY_ORDER.filter(category => snapshot.categories[category] > 0).length} 类活动正在被观测</span>
        </div>
      </div>
      <div className="arch-ranks">
        <RankColumn title="模型" icon={<Cpu size={13} aria-hidden="true" />} items={snapshot.top.models} credits empty="窗口内暂无已完成的模型调用" />
        <RankColumn title="工具" icon={<Wrench size={13} aria-hidden="true" />} items={snapshot.top.tools} credits={false} empty="窗口内暂无工具执行" />
        <RankColumn title="模型服务商" icon={<Cloud size={13} aria-hidden="true" />} items={snapshot.top.providers} credits empty="窗口内暂无服务商调用" />
      </div>
    </section>
  );
}
