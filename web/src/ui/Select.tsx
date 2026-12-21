import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search } from 'lucide-react';
import { cx } from './classNames';

export type SelectOption = {
  value: string;
  label: ReactNode;
  description?: ReactNode;
  /** Optional plain text used for filtering and type-ahead. */
  text?: string;
  disabled?: boolean;
};

type SelectProps = {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  /** Accessible name for the combobox and listbox. */
  label: string;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  searchable?: boolean;
  /** Minimum menu width in CSS pixels; wider triggers take precedence. */
  menuMinWidth?: number;
  ariaDescribedBy?: string;
};

function optionText(option: SelectOption): string {
  if (option.text) return option.text;
  if (typeof option.label === 'string') return option.label;
  return option.value;
}

export function Select({ value, onChange, options, label, placeholder = '请选择', className, disabled = false, searchable, menuMinWidth = 260, ariaDescribedBy }: SelectProps) {
  const uid = useId().replace(/:/g, '');
  const listId = uid + '-list';
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);
  const [position, setPosition] = useState<CSSProperties>({});
  const selected = options.find(option => option.value === value);
  const triggerTitle = selected ? (typeof selected.label === 'string' ? selected.label : selected.text || (typeof selected.description === 'string' ? selected.description : optionText(selected))) : undefined;
  const canSearch = searchable ?? options.length >= 8;
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!canSearch || !q) return options;
    return options.filter(option => (optionText(option) + ' ' + (typeof option.description === 'string' ? option.description : '')).toLowerCase().includes(q));
  }, [options, query, canSearch]);
  const active = activeIndex >= 0 && activeIndex < visible.length ? visible[activeIndex] : undefined;
  const activeDescendant = open && active ? listId + '-opt-' + activeIndex : undefined;
  const showsSearch = canSearch && options.length > 0;

  function reposition(): void {
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const gap = 8;
    const minWidth = Math.min(menuMinWidth, window.innerWidth - 16);
    const width = Math.min(Math.max(r.width, minWidth), window.innerWidth - 16);
    const left = Math.min(Math.max(gap, r.left), Math.max(gap, window.innerWidth - width - gap));
    const below = window.innerHeight - r.bottom - gap - 6;
    const above = r.top - gap - 6;
    const openUp = below < 250 && above > below;
    const next: CSSProperties = { left, width, maxHeight: Math.min(360, Math.max(120, openUp ? above : below)) };
    if (openUp) next.bottom = Math.max(gap, window.innerHeight - r.top + 6);
    else next.top = r.bottom + 6;
    setPosition(next);
  }

  function openMenu(fromEnd = false): void {
    if (disabled) return;
    setQuery('');
    setOpen(true);
    const enabled = options.map((option, index) => option.disabled ? -1 : index).filter(index => index >= 0);
    const selectedIndex = options.findIndex(option => option.value === value && !option.disabled);
    if (selectedIndex >= 0) setActiveIndex(selectedIndex);
    else setActiveIndex(enabled.length ? (fromEnd ? enabled[enabled.length - 1] : enabled[0]) : -1);
  }

  function close(): void {
    setOpen(false);
    setQuery('');
    setActiveIndex(-1);
  }

  function commit(option: SelectOption): void {
    if (option.disabled) return;
    onChange(option.value);
    close();
    triggerRef.current?.focus();
  }

  function move(delta: number): void {
    const enabled = visible.map((option, index) => option.disabled ? -1 : index).filter(index => index >= 0);
    if (!enabled.length) { setActiveIndex(-1); return; }
    const at = enabled.indexOf(activeIndex);
    const next = at < 0 ? (delta > 0 ? 0 : enabled.length - 1) : (at + delta + enabled.length) % enabled.length;
    setActiveIndex(enabled[next]);
  }

  function onTriggerKeyDown(e: KeyboardEvent<HTMLButtonElement>): void {
    if (disabled) return;
    if (e.key === 'Escape' && open) {
      e.preventDefault(); e.stopPropagation(); close(); return;
    }
    if (e.key === 'Tab') { if (open) close(); return; }
    if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
      e.preventDefault();
      if (!open) openMenu(e.key === 'ArrowUp'); else move(e.key === 'ArrowDown' ? 1 : -1);
      return;
    }
    if (e.key === 'Home' && open) { e.preventDefault(); setActiveIndex(visible.findIndex(option => !option.disabled)); return; }
    if (e.key === 'End' && open) { e.preventDefault(); setActiveIndex(visible.map(option => option.disabled ? -1 : 1).lastIndexOf(1)); return; }
    if (open && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault(); e.stopPropagation();
      if (active) commit(active); else close();
      return;
    }
    if (canSearch && e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey && e.key !== ' ') {
      e.preventDefault();
      if (!open) setOpen(true);
      setQuery(previous => previous + e.key);
      setActiveIndex(0);
      return;
    }
    if (open && canSearch && e.key === 'Backspace' && query) {
      e.preventDefault(); setQuery(previous => previous.slice(0, -1)); setActiveIndex(0);
    }
  }

  function onSearchKeyDown(e: KeyboardEvent<HTMLInputElement>): void {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); triggerRef.current?.focus(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); move(e.key === 'ArrowDown' ? 1 : -1); return; }
    if (e.key === 'Enter') { e.preventDefault(); if (active) commit(active); return; }
    if (e.key === 'Tab') { close(); return; }
  }

  useLayoutEffect(() => {
    if (!open) return;
    reposition();
    const update = (event?: Event) => {
      if (event?.type === 'scroll' && event.target instanceof Node && menuRef.current?.contains(event.target)) return;
      reposition();
    };
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => { window.removeEventListener('resize', update); window.removeEventListener('scroll', update, true); };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      close();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.querySelector<HTMLElement>('[data-active="true"]');
    el?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open, query]);

  return (
    <>
      <button ref={triggerRef} type="button" role="combobox" className={cx('yselect-trigger', className)} aria-label={label} aria-expanded={open} aria-autocomplete={canSearch ? 'list' : undefined} aria-controls={open ? listId : undefined} aria-activedescendant={activeDescendant} aria-describedby={ariaDescribedBy} disabled={disabled} title={triggerTitle} onClick={() => { if (open) close(); else openMenu(); }} onKeyDown={onTriggerKeyDown}>
        <span className={cx('yselect-value', !selected && 'is-placeholder')}>{selected ? selected.label : placeholder}</span>
        <ChevronDown size={15} aria-hidden="true" className="yselect-chevron" />
      </button>
      {open ? createPortal(
        <div ref={menuRef} className="yselect-menu" style={position} role="region" aria-label={label + ' 选项'}>
          {showsSearch ? <div className="yselect-search"><Search size={14} aria-hidden="true" /><input role="combobox" aria-label="搜索选项" aria-controls={listId} aria-expanded="true" aria-autocomplete="list" aria-activedescendant={activeDescendant} placeholder="搜索选项…" value={query} maxLength={80} autoComplete="off" spellCheck={false} onChange={event => { setQuery(event.target.value); setActiveIndex(0); }} onKeyDown={onSearchKeyDown} /></div> : null}
          <div ref={listRef} id={listId} role="listbox" aria-label={label} className="yselect-list">
            {visible.length === 0 ? <div className="yselect-empty">没有匹配的选项</div> : visible.map((option, index) => {
              const isSelected = option.value === value;
              return <div key={option.value} id={listId + '-opt-' + index} role="option" aria-selected={isSelected} aria-disabled={option.disabled || undefined} data-active={index === activeIndex} className={cx('yselect-option', isSelected && 'is-selected', option.disabled && 'is-disabled')} onMouseEnter={() => { if (!option.disabled) setActiveIndex(index); }} onMouseDown={event => event.preventDefault()} onClick={() => commit(option)}>
                <span className="yselect-check" aria-hidden="true">{isSelected ? <Check size={14} strokeWidth={2.6} /> : null}</span>
                <span className="yselect-option-copy"><span className="yselect-option-label">{option.label}</span>{option.description ? <small>{option.description}</small> : null}</span>
              </div>;
            })}
          </div>
        </div>, document.body) : null}
    </>
  );
}
