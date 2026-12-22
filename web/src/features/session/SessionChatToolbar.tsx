import { useEffect, useState } from 'react';
import { ListTree, RotateCcw } from 'lucide-react';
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

export default function SessionChatToolbar({ busy, status, hasMore, events, outlineCount = 0, onOpenOutline }: { busy: boolean; status: string; hasMore: boolean; events: ApiEvent[]; outlineCount?: number; onOpenOutline?: () => void }) {
  const progress = busy ? activeTurnProgress(events) : null;
  return <div className="stream-toolbar">
    <div className="stream-toolbar-left">
      {busy ? <div className="stream-live-running">
        <span className="stream-busy"><RotateCcw size={13} className="spin" aria-hidden="true" /> {status === 'rescheduling' ? '遇到临时错误，正在重试…' : '智能体正在工作，请稍候…'}</span>
        {progress ? <RunningTurnClock progress={progress} /> : null}
      </div> : <span className="stream-idle">本轮已结束，输入消息开始下一轮</span>}
    </div>
    <div className="stream-toolbar-right">
      {hasMore ? <span className="stream-count">仅显示最近历史 · 可加载更早记录</span> : null}
      <button type="button" className="outline-open" disabled={outlineCount === 0 || !onOpenOutline} onClick={onOpenOutline} aria-label={outlineCount > 0 ? '打开问答目录，已加载 ' + outlineCount + ' 项' : '问答目录，暂无可列出的已加载问答'} title={outlineCount === 0 ? '发送消息并收到回答后，可在这里按问答定位。' : '查看当前已加载的问答，并跳到对应消息'}>
        <ListTree size={14} aria-hidden="true" /><span>问答目录</span>{outlineCount > 0 ? <span className="outline-open-count" aria-hidden="true">{outlineCount}</span> : null}
      </button>
    </div>
  </div>;
}
