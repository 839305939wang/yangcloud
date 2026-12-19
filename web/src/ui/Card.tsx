import type { ReactNode } from 'react';
import { cx } from './classNames';

export function Card({ children, className, id }: { children: ReactNode; className?: string; id?: string }) { return <div id={id} className={cx('card', className)}>{children}</div>; }

export function Pill({ children, tone = 'slate' }: { children: ReactNode; tone?: 'slate' | 'green' | 'violet' | 'amber' | 'red' | 'blue' | 'dark' }) { return <span className={'pill pill-' + tone}>{children}</span>; }
