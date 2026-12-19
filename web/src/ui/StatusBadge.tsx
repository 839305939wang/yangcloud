const STATUS_LABEL: Record<string, string> = { idle: '空闲', running: '运行中', rescheduling: '重试中', terminated: '已终止', canceling: '正在停止', archived: '已归档' };
export function StatusBadge({ status }: { status: string }) {
  const s = status || 'idle';
  return <span className={'status status-' + s}><span className="status-dot" />{STATUS_LABEL[s] || s}</span>;
}
