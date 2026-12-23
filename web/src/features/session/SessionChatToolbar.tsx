import { useEffect, useState } from 'react';
import { Eye, EyeOff, ListTree, RotateCcw, Search, Type } from 'lucide-react';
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

export default function SessionChatToolbar({ busy, status, hasMore, events, outlineCount = 0, onOpenOutline, findCount = 0, onOpenFind, conversationOnly = false, onToggleConversation, largeReading = false, onToggleLargeReading }: { busy: boolean; status: string; hasMore: boolean; events: ApiEvent[]; outlineCount?: number; onOpenOutline?: () => void; findCount?: number; onOpenFind?: () => void; conversationOnly?: boolean; onToggleConversation?: () => void; largeReading?: boolean; onToggleLargeReading?: () => void }) {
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
      <button type="button" className="outline-open large-reading-toggle" aria-pressed={largeReading} disabled={!onToggleLargeReading} onClick={onToggleLargeReading} aria-label={largeReading ? '大字阅读，已开启；点击恢复标准回答字号' : '大字阅读，未开启；点击放大回答正文'} title={largeReading ? '大字阅读已开启：已放大助手回答的正文、标题、代码与表格。点击恢复标准字号；只影响当前浏览器显示，不改变内容、复制或导出。' : '大字阅读未开启：点击放大助手回答的正文、标题、代码与表格，便于长时间阅读；只影响当前浏览器显示，不改变内容、复制或导出。'}>
        <Type size={14} aria-hidden="true" /><span>大字阅读</span>
      </button>
      <button type="button" className="outline-open conversation-only-toggle" aria-pressed={conversationOnly} disabled={!onToggleConversation} onClick={onToggleConversation} aria-label={conversationOnly ? '只看问答，已开启；关闭后恢复执行摘要、沙箱生命周期与正常结束分隔' : '只看问答，未开启；开启后隐藏执行摘要、沙箱生命周期与正常结束分隔'} title={conversationOnly ? '当前只保留提问、回答、实时进度及重要失败／停止提示。点击恢复完整过程。' : '隐藏工具执行摘要、沙箱生命周期与正常结束分隔，只看提问和回答；失败、中断与异常停止仍保留。'}>
        {conversationOnly ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}<span>只看问答</span>
      </button>
      <button type="button" className="outline-open find-open" disabled={findCount === 0 || !onOpenFind} onClick={onOpenFind} aria-label={findCount > 0 ? '打开会话内查找，可查找 ' + findCount + ' 条消息' : '会话内查找，暂无可查找的已加载文字消息'} title={findCount === 0 ? '收到或加载文字提问、回答后，可在这里查找。' : '查找当前已加载的提问与可读回答，并回到对应消息'}>
        <Search size={14} aria-hidden="true" /><span>查找</span>
      </button>
      <button type="button" className="outline-open" disabled={outlineCount === 0 || !onOpenOutline} onClick={onOpenOutline} aria-label={outlineCount > 0 ? '打开问答目录，已加载 ' + outlineCount + ' 项' : '问答目录，暂无可列出的已加载问答'} title={outlineCount === 0 ? '发送消息并收到回答后，可在这里按问答定位。' : '查看当前已加载的问答，并跳到对应消息'}>
        <ListTree size={14} aria-hidden="true" /><span>问答目录</span>{outlineCount > 0 ? <span className="outline-open-count" aria-hidden="true">{outlineCount}</span> : null}
      </button>
    </div>
  </div>;
}
