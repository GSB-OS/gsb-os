// Small shared pieces for the Announcements pages, built from gso- classes.

import Link from 'next/link';
import type { ReactNode } from 'react';
import { CircleCheck, CircleX, Lock } from 'lucide-react';
import type { Notice } from '@/lib/announcements/notices.ts';

/** design-system/components/PageHeader.md: the one h1, lede, actions. */
export function PageHeader({ title, lede, actions }: { title: string; lede?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="gso-pagehead">
      <div>
        <h1 className="gso-pagehead__title">{title}</h1>
        {lede && <p className="gso-pagehead__lede">{lede}</p>}
      </div>
      {actions && <div className="gso-pagehead__actions">{actions}</div>}
    </div>
  );
}

/** design-system/components/Alert.md, for success and error only. */
export function Alert({ variant, title, children }: { variant: 'success' | 'error'; title: string; children?: ReactNode }) {
  const Icon = variant === 'success' ? CircleCheck : CircleX;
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
    <div className="app-notice">
      <Alert variant={notice.variant} title={notice.title}>
        {notice.body}
      </Alert>
    </div>
  );
}

export function LoadError({ what }: { what: string }) {
  return (
    <Alert variant="error" title={`We couldn't load ${what}`}>
      Try again in a minute.
    </Alert>
  );
}

export function SignedOut() {
  return (
    <div className="gso-empty">
      <Lock aria-hidden="true" />
      <h2 className="gso-empty__title">Sign in to see announcements</h2>
      <p className="gso-empty__body">Announcements are only shown to signed-in Stanford students.</p>
      <Link href="/sign-in?next=/announcements" className="gso-btn gso-btn--primary">
        Sign in
      </Link>
    </div>
  );
}

const PAGES = [
  { key: 'feed', href: '/announcements', label: 'Announcements' },
  { key: 'groups', href: '/announcements/groups', label: 'Groups' },
] as const;

/** Links between the Announcements pages (text links, like EventsNav). */
export function AnnouncementsNav({ current }: { current: (typeof PAGES)[number]['key'] | null }) {
  return (
    <nav aria-label="Announcements pages" className="app-subnav app-notice">
      {PAGES.map((p) =>
        p.key === current ? (
          <span key={p.key} aria-current="page" className="app-subnav__current">
            {p.label}
          </span>
        ) : (
          <Link key={p.key} href={p.href} className="gso-link">
            {p.label}
          </Link>
        ),
      )}
    </nav>
  );
}
