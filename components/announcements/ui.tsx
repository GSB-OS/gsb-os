// Small shared pieces for the Announcements pages and Home, built from gso-
// classes (same shapes as components/events/ui.tsx, kept here so the two
// modules can change independently).

import type { ReactNode } from 'react';
import { CircleCheck, CircleX, Info, TriangleAlert } from 'lucide-react';
import type { Notice } from '@/lib/announcements/notices.ts';

const ALERT_ICONS = { info: Info, success: CircleCheck, warning: TriangleAlert, error: CircleX };

/** design-system/components/Alert.md. Errors are announced right away, others politely. */
export function Alert({ variant, title, children }: { variant: keyof typeof ALERT_ICONS; title: string; children?: ReactNode }) {
  const Icon = ALERT_ICONS[variant];
  return (
    <div className={`gso-alert gso-alert--${variant}`} role={variant === 'error' ? 'alert' : 'status'}>
      <Icon aria-hidden="true" />
      <div>
        <p className="gso-alert__title">{title}</p>
        {children && <p className="gso-alert__body">{children}</p>}
      </div>
    </div>
  );
}

export function NoticeAlert({ notice }: { notice: Notice | null }) {
  if (!notice) return null;
  return (
    <Alert variant={notice.variant} title={notice.title}>
      {notice.body}
    </Alert>
  );
}

/** design-system/components/PageHeader.md: eyebrow, the one h1, lede, actions. */
export function PageHeader({ title, eyebrow, lede, actions }: { title: string; eyebrow?: string; lede?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="gso-pagehead">
      <div>
        {eyebrow && <p className="gso-pagehead__eyebrow eyebrow">{eyebrow}</p>}
        <h1 className="gso-pagehead__title">{title}</h1>
        {lede && <p className="gso-pagehead__lede">{lede}</p>}
      </div>
      {actions && <div className="gso-pagehead__actions">{actions}</div>}
    </div>
  );
}

/** design-system/components/EmptyState.md: icon, title, one sentence, usually one button. */
export function EmptyState({ icon, title, body, action }: { icon: ReactNode; title: string; body: string; action?: ReactNode }) {
  return (
    <div className="gso-empty">
      {icon}
      <h3 className="gso-empty__title">{title}</h3>
      <p className="gso-empty__body">{body}</p>
      {action}
    </div>
  );
}

export function PinnedChip() {
  return <span className="gso-chip gso-chip--info gso-chip--plain">Pinned</span>;
}
