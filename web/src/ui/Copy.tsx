import { useState, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';
import { copyText } from '../util';
import { cx } from './classNames';

export function CopyButton({ text, label, className, ariaLabel }: { text: string; label?: string; className?: string; ariaLabel?: string }) {
  const [done, setDone] = useState(false);
  return <button type="button" aria-label={done ? '已复制' : (ariaLabel || label || '复制')} title={ariaLabel || label || '复制'} className={cx('copy-btn', className)} onClick={async () => { if (await copyText(text)) { setDone(true); window.setTimeout(() => setDone(false), 1500); } }}>{done ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}{label ? <span>{done ? '已复制' : label}</span> : null}<span className="sr-only" role="status" aria-live="polite">{done ? '已复制到剪贴板' : ''}</span></button>;
}

export function CodeBlock({ code, label, className }: { code: string; label?: string; className?: string }) {
  return <div className={cx('code-wrap', className)}>{label ? <div className="code-label"><span>{label}</span><CopyButton text={code} ariaLabel={label ? '复制' + label : '复制代码'} /></div> : null}<pre className="code-block" role="group" aria-label={label ? label + ' 代码块' : '代码块'} tabIndex={0}><code>{code}</code></pre></div>;
}

export function Kbd({ children }: { children: ReactNode }) { return <kbd className="kbd">{children}</kbd>; }
