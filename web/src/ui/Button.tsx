import { useEffect, useRef, type ComponentPropsWithRef } from 'react';
import { Loader2 } from 'lucide-react';
import { cx } from './classNames';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline' | 'green';
export function btnClass(variant: ButtonVariant = 'secondary', size: 'sm' | 'md' | 'lg' = 'md'): string { return 'btn btn-' + variant + ' btn-' + size; }

type ButtonProps = ComponentPropsWithRef<'button'> & { variant?: ButtonVariant; size?: 'sm' | 'md' | 'lg'; loading?: boolean };
export function Button({ variant = 'secondary', size = 'md', loading, children, className, disabled, type, onFocus, onBlur, ...rest }: ButtonProps) {
  // Disabling a focused button makes the browser move focus to the document.
  // If loading leaves the dialog mounted (for example after a conflict),
  // return focus to the action only when nothing else has claimed it.
  const actionRef = useRef<HTMLButtonElement | null>(null);
  const hadFocus = useRef(false);
  const wasLoading = useRef(false);
  useEffect(() => {
    if (loading) { wasLoading.current = true; return; }
    if (!wasLoading.current) return;
    wasLoading.current = false;
    const active = document.activeElement;
    const shouldRestore = hadFocus.current && (!active || active === document.body) && actionRef.current?.isConnected;
    hadFocus.current = false;
    if (shouldRestore) actionRef.current?.focus({ preventScroll: true });
  }, [loading]);
  return <button type={type || 'button'} className={cx(btnClass(variant, size), className)} disabled={disabled || loading} {...rest} onFocus={event => { hadFocus.current = true; onFocus?.(event); }} onBlur={event => { if (event.relatedTarget) hadFocus.current = false; onBlur?.(event); }} ref={node => { actionRef.current = node; if (typeof rest.ref === 'function') rest.ref(node); else if (rest.ref) (rest.ref as { current: HTMLButtonElement | null }).current = node; }}>{loading ? <Loader2 size={15} className="spin" /> : null}{children}</button>;
}
