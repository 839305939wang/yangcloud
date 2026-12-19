import type { ReactNode } from 'react';

export function PageHeader({ eyebrow, title, description, actions, children }: { eyebrow?: string; title: ReactNode; description?: ReactNode; actions?: ReactNode; children?: ReactNode }) {
  return <div className="page-header"><div className="page-header-text">{eyebrow ? <div className="eyebrow">{eyebrow}</div> : null}<h1>{title}</h1>{description ? <p>{description}</p> : null}{children}</div>{actions ? <div className="page-header-actions">{actions}</div> : null}</div>;
}
