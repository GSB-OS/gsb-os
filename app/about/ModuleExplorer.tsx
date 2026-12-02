'use client';

// The five modules as segmented tabs (design-system/components/Tabs.md). It
// follows the WAI-ARIA tabs pattern: one tab stop, arrow keys, Home and End
// move between tabs, and the tab selects as soon as it has focus. The
// selected module is kept in the URL (?module=events) so the view survives a
// reload and can be shared. Without JavaScript the server-rendered tab still
// shows, and every module's "Open" link works.

import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowRight, CalendarDays, Car, CircleCheck, GraduationCap, Megaphone, ShoppingBag } from 'lucide-react';
import { MODULES, type ModuleId } from './content.ts';
import styles from './about.module.css';

const ICONS = { announcements: Megaphone, academics: GraduationCap, events: CalendarDays, marketplace: ShoppingBag, rideshare: Car };

export function ModuleExplorer({ initial, examples }: { initial: ModuleId; examples: Record<ModuleId, ReactNode> }) {
  const [selected, setSelected] = useState<ModuleId>(initial);
  const tabs = useRef<Record<string, HTMLButtonElement | null>>({});

  function select(id: ModuleId, focus = false) {
    setSelected(id);
    if (focus) tabs.current[id]?.focus();
    const url = new URL(window.location.href);
    url.searchParams.set('module', id);
    window.history.replaceState(window.history.state, '', url);
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const i = MODULES.findIndex((m) => m.id === selected);
    const last = MODULES.length - 1;
    const next = { ArrowRight: i === last ? 0 : i + 1, ArrowLeft: i === 0 ? last : i - 1, Home: 0, End: last }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    select(MODULES[next].id, true);
  }

  return (
    <div className={styles.section}>
      <div className={styles.tabsRow}>
        <div className="gso-tabs" role="tablist" aria-label="Modules" onKeyDown={onKeyDown}>
          {MODULES.map((m) => (
            <button
              key={m.id}
              ref={(el) => {
                tabs.current[m.id] = el;
              }}
              type="button"
              role="tab"
              id={`tab-${m.id}`}
              aria-selected={m.id === selected}
              aria-controls={`panel-${m.id}`}
              tabIndex={m.id === selected ? 0 : -1}
              onClick={() => select(m.id)}
            >
              {m.name}
            </button>
          ))}
        </div>
      </div>

      {MODULES.map((m) => {
        const Icon = ICONS[m.id];
        return (
          <div
            key={m.id}
            id={`panel-${m.id}`}
            role="tabpanel"
            aria-labelledby={`tab-${m.id}`}
            tabIndex={0}
            hidden={m.id !== selected}
            className={styles.panel}
          >
            <div className={styles.panelMain}>
              <div className={styles.panelTitleRow}>
                <span className={styles.disc}>
                  <Icon aria-hidden="true" />
                </span>
                <h3 className="heading-2">{m.name}</h3>
              </div>
              <p className={styles.panelSummary}>{m.summary}</p>
              <ul className={`${styles.doList} body`}>
                {m.can.map((c) => (
                  <li key={c.lead}>
                    <CircleCheck aria-hidden="true" />
                    <span>
                      <strong>{c.lead}</strong> {c.detail}
                    </span>
                  </li>
                ))}
              </ul>
              <Link href={m.href} className={`gso-btn gso-btn--secondary ${styles.panelLink}`}>
                Open {m.name}
                <ArrowRight aria-hidden="true" />
              </Link>
            </div>
            <div className={styles.panelAside}>
              <p className="eyebrow">Example</p>
              {examples[m.id]}
            </div>
          </div>
        );
      })}
    </div>
  );
}
