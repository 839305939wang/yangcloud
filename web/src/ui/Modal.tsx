import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { Button } from './Button';

// All dialogs (including nested confirmations) share one stack. Only the top
// layer handles Escape and Tab, while the application root is inert.
const modalStack: object[] = [];
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function visibleFocusables(container: HTMLElement | null): HTMLElement[] {
  if (!container) return [];
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(el => !el.hasAttribute('disabled') && el.getAttribute('aria-hidden') !== 'true' && (el.getClientRects().length > 0 || el.offsetWidth > 0 || el.offsetHeight > 0));
}

function lockBehindModals(): void {
  if (modalStack.length !== 1) return;
  document.body.classList.add('modal-open');
  document.getElementById('root')?.setAttribute('inert', '');
}

function unlockBehindModals(): void {
  if (modalStack.length > 0) return;
  document.body.classList.remove('modal-open');
  document.getElementById('root')?.removeAttribute('inert');
}

export type ModalFooter = ReactNode | ((requestClose: () => void) => ReactNode);
export type CloseGuard = { title?: string; description: ReactNode; confirmLabel?: string };

export function Modal({ open, onClose, title, subtitle, children, footer, size = 'md', className, returnFocus, closeGuard }: { open: boolean; onClose: () => void; title: ReactNode; subtitle?: ReactNode; children: ReactNode; footer?: ModalFooter; size?: 'sm' | 'md' | 'lg' | 'xl'; className?: string; returnFocus?: () => HTMLElement | null; closeGuard?: CloseGuard }) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [confirmingClose, setConfirmingClose] = useState(false);
  const guarded = !!closeGuard;
  // A guarded dialog routes its own X, backdrop, Escape, and supplied footer through one confirmation.
  const requestClose = () => { if (guarded) setConfirmingClose(true); else onCloseRef.current(); };
  useEffect(() => { if (!open) setConfirmingClose(false); }, [open]);
  // Capture during the open transition render, before a child autoFocus or a portal mount can move focus away from the opener.
  const wasOpenRef = useRef(false);
  const openerRef = useRef<HTMLElement | null>(null);
  if (open && !wasOpenRef.current) openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  wasOpenRef.current = open;
  useEffect(() => {
    if (!open) return;
    const token = {};
    const previousFocus = openerRef.current;
    modalStack.push(token);
    lockBehindModals();
    const frame = window.requestAnimationFrame(() => {
      const dialog = dialogRef.current;
      if (!dialog || modalStack[modalStack.length - 1] !== token) return;
      if (dialog.contains(document.activeElement)) return;
      // Prefer the first form control in the body; confirmations focus Cancel.
      const body = dialog.querySelector<HTMLElement>('.modal-body');
      const foot = dialog.querySelector<HTMLElement>('.modal-foot');
      const initial = visibleFocusables(body)[0] || visibleFocusables(foot)[0] || visibleFocusables(dialog)[0];
      (initial || dialog).focus({ preventScroll: true });
    });
    const onKey = (event: KeyboardEvent) => {
      if (modalStack[modalStack.length - 1] !== token) return;
      const dialog = dialogRef.current;
      if (!dialog) return;
      if (event.key === 'Escape') {
        if (event.defaultPrevented) return;
        event.preventDefault();
        if (guarded) setConfirmingClose(true); else onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = visibleFocusables(dialog);
      if (items.length === 0) { event.preventDefault(); dialog.focus({ preventScroll: true }); return; }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (event.shiftKey) {
        if (active === first || !dialog.contains(active)) { event.preventDefault(); last.focus(); }
      } else if (active === last || !dialog.contains(active)) {
        event.preventDefault(); first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('keydown', onKey);
      const index = modalStack.indexOf(token);
      if (index >= 0) modalStack.splice(index, 1);
      unlockBehindModals();
      window.requestAnimationFrame(() => {
        const usable = (el: HTMLElement | null | undefined): el is HTMLElement => !!el && el !== document.body && el !== document.documentElement && el.isConnected && !el.closest('[inert]');
        const target = usable(previousFocus) ? previousFocus : returnFocus?.();
        if (usable(target)) target.focus({ preventScroll: true });
      });
    };
  }, [open, guarded]);
  if (!open) return null;
  const content = (
    <>
    <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) requestClose(); }}>
      <div ref={dialogRef} tabIndex={-1} className={'modal modal-' + size + (className ? ' ' + className : '')} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="modal-head">
          <div><h2 id={titleId}>{title}</h2>{subtitle ? <p className="modal-sub">{subtitle}</p> : null}</div>
          <button type="button" className="icon-btn" onClick={requestClose} aria-label="关闭弹窗"><X size={19} /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer ? <div className="modal-foot">{typeof footer === 'function' ? footer(requestClose) : footer}</div> : null}
      </div>
    </div>
    {closeGuard ? <ConfirmModal open={confirmingClose} onClose={() => setConfirmingClose(false)} onConfirm={() => { setConfirmingClose(false); onCloseRef.current(); }} title={closeGuard.title || '放弃未保存的修改？'} description={closeGuard.description} confirmLabel={closeGuard.confirmLabel || '放弃修改并关闭'} danger /> : null}
    </>
  );
  return createPortal(content, document.body);
}

export function ConfirmModal({ open, onClose, onConfirm, title, description, confirmLabel = '确认', danger, loading, returnFocus }: { open: boolean; onClose: () => void; onConfirm: () => void; title: string; description: ReactNode; confirmLabel?: string; danger?: boolean; loading?: boolean; returnFocus?: () => HTMLElement | null }) {
  return <Modal open={open} onClose={onClose} title={title} size="sm" returnFocus={returnFocus} footer={<><Button onClick={onClose}>取消</Button><Button variant={danger ? 'danger' : 'primary'} loading={loading} onClick={onConfirm}>{confirmLabel}</Button></>}>
    <div className="confirm-text">{description}</div>
  </Modal>;
}
