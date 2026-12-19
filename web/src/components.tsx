import { useEffect, useId, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Bot, Check, Code2, Copy, Loader2, PenLine, Search, Sparkles, Terminal, X } from 'lucide-react';
import { copyText } from './util';

export function cx(...parts: Array<string | false | null | undefined>): string { return parts.filter(Boolean).join(' '); }

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline' | 'green';
export function btnClass(variant: ButtonVariant = 'secondary', size: 'sm' | 'md' | 'lg' = 'md'): string { return 'btn btn-' + variant + ' btn-' + size; }

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: 'sm' | 'md' | 'lg'; loading?: boolean };
export function Button({ variant = 'secondary', size = 'md', loading, children, className, disabled, type, ...rest }: ButtonProps) {
  return <button type={type || 'button'} className={cx(btnClass(variant, size), className)} disabled={disabled || loading} {...rest}>{loading ? <Loader2 size={15} className="spin" /> : null}{children}</button>;
}

export function Card({ children, className, id }: { children: ReactNode; className?: string; id?: string }) { return <div id={id} className={cx('card', className)}>{children}</div>; }

export function Pill({ children, tone = 'slate' }: { children: ReactNode; tone?: 'slate' | 'green' | 'violet' | 'amber' | 'red' | 'blue' | 'dark' }) { return <span className={'pill pill-' + tone}>{children}</span>; }

const STATUS_LABEL: Record<string, string> = { idle: '空闲', running: '运行中', rescheduling: '重试中', terminated: '已终止', canceling: '正在停止', archived: '已归档' };
export function StatusBadge({ status }: { status: string }) {
  const s = status || 'idle';
  return <span className={'status status-' + s}><span className="status-dot" />{STATUS_LABEL[s] || s}</span>;
}

export const AGENT_COLORS = [
  { key: 'emerald', label: '翡翠绿' }, { key: 'violet', label: '紫罗兰' }, { key: 'amber', label: '琥珀黄' },
  { key: 'sky', label: '天空蓝' }, { key: 'rose', label: '玫瑰红' }, { key: 'orange', label: '活力橙' },
  { key: 'teal', label: '松石绿' }, { key: 'slate', label: '石墨灰' },
];
export const AGENT_ICONS = [
  { key: 'code', label: '代码' }, { key: 'search', label: '研究' }, { key: 'pen', label: '写作' },
  { key: 'sparkles', label: '创意' }, { key: 'bot', label: '通用' }, { key: 'terminal', label: '终端' },
];
export function AgentGlyph({ icon = 'code', color = 'emerald', size = 'md', name }: { icon?: string; color?: string; size?: 'xs' | 'sm' | 'md' | 'lg'; name?: string }) {
  const px = size === 'xs' ? 14 : size === 'sm' ? 18 : size === 'md' ? 23 : 32;
  const ic = icon === 'search' ? <Search size={px} /> : icon === 'pen' ? <PenLine size={px} /> : icon === 'sparkles' ? <Sparkles size={px} /> : icon === 'bot' ? <Bot size={px} /> : icon === 'terminal' ? <Terminal size={px} /> : <Code2 size={px} />;
  return <span className={'glyph glyph-' + color + ' glyph-' + size} title={name}>{ic}</span>;
}

export function Modal({ open, onClose, title, subtitle, children, footer, size = 'md', className }: { open: boolean; onClose: () => void; title: ReactNode; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode; size?: 'sm' | 'md' | 'lg' | 'xl'; className?: string }) {
  const titleId = useId();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={'modal modal-' + size + (className ? ' ' + className : '')} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="modal-head">
          <div><h2 id={titleId}>{title}</h2>{subtitle ? <p className="modal-sub">{subtitle}</p> : null}</div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭"><X size={19} /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer ? <div className="modal-foot">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  );
}

export function ConfirmModal({ open, onClose, onConfirm, title, description, confirmLabel = '确认', danger, loading }: { open: boolean; onClose: () => void; onConfirm: () => void; title: string; description: ReactNode; confirmLabel?: string; danger?: boolean; loading?: boolean }) {
  return <Modal open={open} onClose={onClose} title={title} size="sm" footer={<><Button onClick={onClose}>取消</Button><Button variant={danger ? 'danger' : 'primary'} loading={loading} onClick={onConfirm}>{confirmLabel}</Button></>}>
    <div className="confirm-text">{description}</div>
  </Modal>;
}

export function Field({ label, hint, required, children, className }: { label?: ReactNode; hint?: ReactNode; required?: boolean; children: ReactNode; className?: string }) {
  return <div className={cx('field', className)}>{label ? <div className="field-label">{label}{required ? <span className="req">*</span> : null}</div> : null}{children}{hint ? <div className="field-hint">{hint}</div> : null}</div>;
}

export function Switch({ checked, onChange, disabled, label }: { checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean; label?: string }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} className={cx('switch', checked && 'on')} onClick={() => onChange(!checked)}><span className="switch-thumb" /></button>;
}

export function EmptyState({ icon, title, description, action }: { icon?: ReactNode; title: string; description?: ReactNode; action?: ReactNode }) {
  return <div className="empty"><div className="empty-icon">{icon || <Sparkles size={26} />}</div><h2>{title}</h2>{description ? <p>{description}</p> : null}{action ? <div className="empty-action">{action}</div> : null}</div>;
}

export function PageHeader({ eyebrow, title, description, actions, children }: { eyebrow?: string; title: ReactNode; description?: ReactNode; actions?: ReactNode; children?: ReactNode }) {
  return <div className="page-header"><div className="page-header-text">{eyebrow ? <div className="eyebrow">{eyebrow}</div> : null}<h1>{title}</h1>{description ? <p>{description}</p> : null}{children}</div>{actions ? <div className="page-header-actions">{actions}</div> : null}</div>;
}

export function Spinner({ size = 18 }: { size?: number }) { return <Loader2 size={size} className="spin" />; }

export function LoadingBlock({ label = '加载中…' }: { label?: string }) { return <div className="loading-block"><Spinner size={22} /><span>{label}</span></div>; }

export function CopyButton({ text, label, className, ariaLabel }: { text: string; label?: string; className?: string; ariaLabel?: string }) {
  const [done, setDone] = useState(false);
  return <button type="button" aria-label={done ? '已复制' : (ariaLabel || label || '复制')} title={ariaLabel || label || '复制'} className={cx('copy-btn', className)} onClick={async () => { if (await copyText(text)) { setDone(true); window.setTimeout(() => setDone(false), 1500); } }}>{done ? <Check size={14} /> : <Copy size={14} />}{label ? <span>{done ? '已复制' : label}</span> : null}</button>;
}

export function CodeBlock({ code, label, className }: { code: string; label?: string; className?: string }) {
  return <div className={cx('code-wrap', className)}>{label ? <div className="code-label"><span>{label}</span><CopyButton text={code} ariaLabel={label ? '复制' + label : '复制代码'} /></div> : null}<pre className="code-block"><code>{code}</code></pre></div>;
}

export function Kbd({ children }: { children: ReactNode }) { return <kbd className="kbd">{children}</kbd>; }
