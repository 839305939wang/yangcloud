import type { ReactNode } from 'react';
import { cx } from './classNames';

export function Field({ label, hint, required, children, className }: { label?: ReactNode; hint?: ReactNode; required?: boolean; children: ReactNode; className?: string }) {
  return <div className={cx('field', className)}>{label ? <div className="field-label">{label}{required ? <span className="req">*</span> : null}</div> : null}{children}{hint ? <div className="field-hint">{hint}</div> : null}</div>;
}

export function Switch({ checked, onChange, disabled, label }: { checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean; label?: string }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} className={cx('switch', checked && 'on')} onClick={() => onChange(!checked)}><span className="switch-thumb" /></button>;
}
