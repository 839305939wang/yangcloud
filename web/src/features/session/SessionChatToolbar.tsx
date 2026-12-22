import { useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import type { ApiEvent } from '../../types';
import { activeTurnProgress, liveTurnSummary, type LiveTurnProgress } from './turnMetrics';

/** Presentational clock: a supplied time makes the visible wording deterministic in checks. */
export function LiveTurnClock({ progress, now }: { progress: LiveTurnProgress; now: number }) {
  return <span className="stream-live" role="timer" aria-live="off">{liveTurnSummary(progress, now)}</span>;
}

function RunningTurnClock({ progress }: { progress: LiveTurnProgress }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    // Re-read the wall clock on each tick so a background tab catches up when it returns.
    const tick = () => setNow(Date.now());
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [progress.startedAt]);
  return <LiveTurnClock progress={progress} now={now} />;
}

export default function SessionChatToolbar({ busy, status, hasMore, events }: { busy: boolean; status: string; hasMore: boolean; events: ApiEvent[] }) {
  const progress = busy ? activeTurnProgress(events) : null;
  return <div className="stream-toolbar">
    <div className="stream-toolbar-left">
      {busy ? <div className="stream-live-running">
        <span className="stream-busy"><RotateCcw size={13} className="spin" aria-hidden="true" /> {status === 'rescheduling' ? '遇到临时错误，正在重试…' : '智能体正在工作，请稍候…'}</span>
        {progress ? <RunningTurnClock progress={progress} /> : null}
      </div> : <span className="stream-idle">本轮已结束，输入消息开始下一轮</span>}
    </div>
    {hasMore ? <span className="stream-count">仅显示最近历史 · 可加载更早记录</span> : null}
  </div>;
}
