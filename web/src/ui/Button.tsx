import type { ButtonHTMLAttributes } from 'react';
import { Loader2 } from 'lucide-react';
import { cx } from './classNames';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline' | 'green';
export function btnClass(variant: ButtonVariant = 'secondary', size: 'sm' | 'md' | 'lg' = 'md'): string { return 'btn btn-' + variant + ' btn-' + size; }

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: 'sm' | 'md' | 'lg'; loading?: boolean };
export function Button({ variant = 'secondary', size = 'md', loading, children, className, disabled, type, ...rest }: ButtonProps) {
  return <button type={type || 'button'} className={cx(btnClass(variant, size), className)} disabled={disabled || loading} {...rest}>{loading ? <Loader2 size={15} className="spin" /> : null}{children}</button>;
}
