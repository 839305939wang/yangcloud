import { RotateCcw } from 'lucide-react';

export default function SessionChatToolbar({ busy, status, hasMore }: { busy: boolean; status: string; hasMore: boolean }) {
  return <div className="stream-toolbar">
    <div className="stream-toolbar-left">
      {busy ? <span className="stream-busy"><RotateCcw size={13} className="spin" /> {status === 'rescheduling' ? '遇到临时错误，正在重试…' : '智能体正在工作，请稍候…'}</span> : <span className="stream-idle">本轮已结束，输入消息开始下一轮</span>}
    </div>
    {hasMore ? <span className="stream-count">仅显示最近历史 · 可加载更早记录</span> : null}
  </div>;
}
