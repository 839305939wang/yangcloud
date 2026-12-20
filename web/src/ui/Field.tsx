import { cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from 'react';
import { cx } from './classNames';

export function Field({ label, hint, required, children, className }: { label?: ReactNode; hint?: ReactNode; required?: boolean; children: ReactNode; className?: string }) {
  const generatedId = useId();
  const hintId = hint ? generatedId + '-hint' : undefined;
  const isDirectControl = isValidElement<{ id?: string; 'aria-describedby'?: string }>(children) && typeof children.type === 'string' && ['input', 'textarea', 'select'].includes(children.type);
  const controlId = isDirectControl ? (children.props.id || generatedId) : undefined;
  const control = isDirectControl && controlId ? cloneElement(children as ReactElement<{ id?: string; 'aria-describedby'?: string }>, {
    id: controlId,
    'aria-describedby': [children.props['aria-describedby'], hintId].filter(Boolean).join(' ') || undefined,
  }) : children;
  return <div className={cx('field', className)}>{label ? (controlId ? <label className="field-label" htmlFor={controlId}>{label}{required ? <span className="req">*</span> : null}</label> : <div className="field-label">{label}{required ? <span className="req">*</span> : null}</div>) : null}{control}{hint ? <div id={hintId} className="field-hint">{hint}</div> : null}</div>;
}

export function Switch({ checked, onChange, disabled, label }: { checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean; label?: string }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} className={cx('switch', checked && 'on')} onClick={() => onChange(!checked)}><span className="switch-thumb" /></button>;
}
