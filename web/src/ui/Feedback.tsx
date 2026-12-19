import type { ReactNode } from 'react';
import { Loader2, Sparkles } from 'lucide-react';

export function EmptyState({ icon, title, description, action }: { icon?: ReactNode; title: string; description?: ReactNode; action?: ReactNode }) {
  return <div className="empty"><div className="empty-icon">{icon || <Sparkles size={26} />}</div><h2>{title}</h2>{description ? <p>{description}</p> : null}{action ? <div className="empty-action">{action}</div> : null}</div>;
}

export function Spinner({ size = 18 }: { size?: number }) { return <Loader2 size={size} className="spin" />; }

export function LoadingBlock({ label = '加载中…' }: { label?: string }) { return <div className="loading-block"><Spinner size={22} /><span>{label}</span></div>; }
