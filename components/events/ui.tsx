// Small shared pieces for the Events pages, built from gso- classes.

import type { ReactNode } from 'react';
import { CircleCheck, CircleX, Info, Lock, TriangleAlert } from 'lucide-react';
import { CATEGORY_LABELS, type Category } from '@/lib/events/validation.js';
import { formatDate } from '@/lib/events/format.js';
import { SOURCE_LABELS, type EventSource } from '@/lib/events/sources.js';

/** Where an imported event comes from: "Stanford Events", "GSB website". */
export function SourceChip({ source }: { source: EventSource }) {
  return <span className="gso-chip gso-chip--muted gso-chip--plain">{SOURCE_LABELS[source]}</span>;
}

/** design-system gso-dateblock: "THU" over "12", in Pacific time. Decorative: the date is also written out. */
export function DateBlock({ instant }: { instant: Date }) {
  // The month over the day ("FEB 1"): with only the weekday, events past this
  // week didn't say which month they're in (user test, Dec 2). The weekday is
  // in the card's meta line.
  const [month, day] = formatDate(instant).split(', ')[1].split(' ');
  return (
    <span className="gso-dateblock" aria-hidden="true">
      <span className="gso-dateblock__dow">{month}</span>
      <span className="gso-dateblock__day">{day}</span>
    </span>
  );
}

/** design-system gso-meter: how full an event is, in its category color. The count is written next to it. */
export function CapacityMeter({ going, capacity, category }: { going: number; capacity: number; category: Category }) {
  const pct = Math.min(100, Math.round((going / Math.max(capacity, 1)) * 100));
  return (
    <span className={`gso-meter app-meter--${category}`} aria-hidden="true">
      <span className="gso-meter__fill" style={{ width: `${pct}%` }} />
    </span>
  );
}

export function CategoryChip({ category }: { category: Category }) {
  return <span className={`gso-chip gso-chip--${category}`}>{CATEGORY_LABELS[category]}</span>;
}

const ALERT_ICONS = { info: Info, success: CircleCheck, warning: TriangleAlert, error: CircleX };

/** design-system/components/Alert.md. Errors are announced right away; others politely. */
export function Alert({
  variant,
  title,
  children,
  block,
}: {
  variant: keyof typeof ALERT_ICONS;
  title: string;
  children?: ReactNode;
  /** The body holds block content (such as a list), so it isn't wrapped in a <p>. */
  block?: boolean;
}) {
  const Icon = ALERT_ICONS[variant];
  return (
    <div className={`gso-alert gso-alert--${variant}`} role={variant === 'error' ? 'alert' : 'status'}>
      <Icon aria-hidden="true" />
      <div>
        <p className="gso-alert__title">{title}</p>
        {children && (block ? <div className="gso-alert__body">{children}</div> : <p className="gso-alert__body">{children}</p>)}
      </div>
    </div>
  );
}

/** Shown when nobody is signed in (always, in production, until real sign-in lands). */
export function SignedOut() {
  return (
    <div className="gso-empty">
      <Lock aria-hidden="true" />
      <h2 className="gso-empty__title">Sign in to see events</h2>
      <p className="gso-empty__body">Events are only shown to signed-in Stanford students.</p>
    </div>
  );
}

/**
 * design-system/components/PageHeader.md: eyebrow, the one h1, lede, actions.
 * `backLink` sits above the title, inside the header's own spacing (the event page).
 */
export function PageHeader({
  title,
  eyebrow,
  lede,
  actions,
  backLink,
}: {
  title: string;
  backLink?: ReactNode;
  eyebrow?: string;
  lede?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="gso-pagehead">
      <div>
        {backLink}
        {eyebrow && <p className="gso-pagehead__eyebrow eyebrow">{eyebrow}</p>}
        <h1 className="gso-pagehead__title">{title}</h1>
        {lede && <p className="gso-pagehead__lede">{lede}</p>}
      </div>
      {actions && <div className="gso-pagehead__actions">{actions}</div>}
    </div>
  );
}

/** "Jordan L.": first name and last initial, as in the writing guide's people lists. */
export function shortName(name: string): string {
  const [first, ...rest] = name.trim().split(/\s+/);
  const last = rest.at(-1);
  return last ? `${first} ${last[0]}.` : first;
}
