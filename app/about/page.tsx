// /about: the public landing page. Shows anyone, signed in or not, what GSB OS
// offers, how to get started and how to add to it. It reads nothing from the
// database: what students post is only for signed-in students (see /privacy),
// so every card here is a labeled example, not real data.
//
// Keep it true: describe only what the app does today (content.ts). Copy
// follows design-system/voice-and-writing.md; layout is in about.module.css.

import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Link from 'next/link';
import {
  Armchair,
  ArrowRight,
  CalendarPlus,
  Car,
  Check,
  EyeOff,
  Lightbulb,
  Mail,
  Megaphone,
  MessageSquare,
  ShieldCheck,
  Star,
  Tag,
} from 'lucide-react';
import { currentUser } from '@/lib/auth/index.ts';
import { DateBlock } from '@/components/events/ui.tsx';
import { SEP, formatDateTime, formatEventWhen } from '@/lib/events/format.js';
import { addDays, pacificDate, pacificToUtc, weekdayMondayFirst } from '@/lib/events/calendar.js';
import { ModuleExplorer } from './ModuleExplorer.tsx';
import { TEAM_EMAIL, toModuleId, type ModuleId } from './content.ts';
import styles from './about.module.css';

export const metadata: Metadata = {
  title: 'About',
  description:
    'What GSB OS does for Stanford MBA students: announcements, course reviews, events, a marketplace and rideshare, in one place.',
};
export const dynamic = 'force-dynamic';

/** The next given weekday (Monday = 0) at least `minDays` ahead, at a Pacific wall time. */
function upcoming(now: Date, weekday: number, minDays: number, hour: number, minute = 0): Date {
  const today = pacificDate(now);
  let day = addDays(today, minDays);
  while (weekdayMondayFirst(day) !== weekday) day = addDays(day, 1);
  return pacificToUtc({ ...day, hour, minute });
}

export default async function AboutPage({ searchParams }: { searchParams: Promise<{ module?: string | string[] }> }) {
  const [params, user] = await Promise.all([searchParams, currentUser().catch(() => null)]);
  const now = new Date();
  // Example dates move with the calendar so the page never shows a past event.
  const soccer = { starts: upcoming(now, 3, 2, 18), ends: upcoming(now, 3, 2, 20) };
  const mixer = { starts: upcoming(now, 1, 2, 17, 30), ends: upcoming(now, 1, 2, 19) };
  const ride = upcoming(now, 4, 2, 7, 30);

  const examples: Record<ModuleId, ReactNode> = {
    announcements: (
      <>
        <AnnouncementExample />
        <div className={styles.example}>
          <span className={styles.disc}>
            <Check aria-hidden="true" />
          </span>
          <div className={styles.exampleBody}>
            <p className={styles.exampleTitle}>Outdoor Club</p>
            <p className={styles.exampleMeta}>Following{SEP}214 followers</p>
          </div>
        </div>
      </>
    ),
    academics: (
      <>
        <div className={styles.example}>
          <span className={styles.disc}>
            <Star aria-hidden="true" />
          </span>
          <div className={styles.exampleBody}>
            <span className={styles.exampleRow}>
              <Stars value={4} />
              <span className="gso-rating__count">MBA student{SEP}Autumn 2026</span>
            </span>
            <p className={styles.exampleMeta}>
              Heavy reading in weeks 3–5, but the cases stick with you. Take it if you want to run a team someday.
            </p>
          </div>
        </div>
        <div className={styles.example}>
          <span className={styles.disc}>
            <Lightbulb aria-hidden="true" />
          </span>
          <div className={styles.exampleBody}>
            <p className={styles.exampleTitle}>Bidding tip</p>
            <p className={styles.exampleMeta}>Popular with MBA2s, so it usually fills in the first round.</p>
          </div>
        </div>
      </>
    ),
    events: (
      <>
        <EventExample {...soccer} title="Intramural soccer final" place="Roble Field" category="sports" going={32} capacity={40} />
        <EventExample {...mixer} title="Winter quarter mixer" place="Town Square" category="social" going={60} capacity={60} waitlist={5} />
      </>
    ),
    marketplace: (
      <div className={styles.example}>
        <span className={styles.thumb}>
          <Armchair aria-hidden="true" />
        </span>
        <div className={styles.exampleBody}>
          <p className={styles.exampleTitle}>IKEA desk, white</p>
          <p className={styles.exampleMeta}>Furniture{SEP}Alex P.</p>
          <p className={`gso-price ${styles.tabular}`}>$40</p>
        </div>
      </div>
    ),
    rideshare: <RideExample when={ride} />,
  };

  return (
    <div className={`gso-container ${styles.page}`}>
      <section className={styles.hero} aria-labelledby="about-title">
        <div className={styles.heroText}>
          <p className="gso-pagehead__eyebrow">For Stanford MBAs</p>
          <h1 id="about-title" className={`display ${styles.title}`}>
            Your two years at the GSB, <span className={styles.titleAccent}>in one place</span>
          </h1>
          <p className={styles.lede}>
            Announcements from your groups, course reviews and bidding tips, events, a marketplace, and rideshare. Built
            by classmates, for classmates.
          </p>
          <div className={styles.actions}>
            {user ? (
              <Link href="/" className="gso-btn gso-btn--primary">
                Go to Home
              </Link>
            ) : (
              <Link href="/sign-in" className="gso-btn gso-btn--primary">
                Sign in
              </Link>
            )}
            <a href="#modules" className="gso-btn gso-btn--secondary">
              See what's inside
            </a>
          </div>
          <ul className={styles.facts}>
            <li>
              <Check aria-hidden="true" />
              Stanford accounts only
            </li>
            <li>
              <Check aria-hidden="true" />
              Free, with no ads
            </li>
            <li>
              <Check aria-hidden="true" />
              Built by MBA students
            </li>
          </ul>
        </div>

        <figure className={styles.preview}>
          <div className={styles.previewHead}>
            <p className="eyebrow">Example</p>
            <figcaption className={styles.previewCaption}>What Home looks like</figcaption>
          </div>
          <p className="heading-2">Hi, Sam</p>
          <EventExample {...soccer} title="Intramural soccer final" place="Roble Field" category="sports" going={32} capacity={40} />
          <AnnouncementExample />
          <RideExample when={ride} />
        </figure>
      </section>

      <section id="modules" className={styles.section} aria-labelledby="modules-heading">
        <div className={styles.sectionHead}>
          <p className="gso-pagehead__eyebrow">Five modules</p>
          <h2 id="modules-heading" className="heading-1">
            One site instead of a dozen chats
          </h2>
          <p className={styles.sectionLede}>
            Everything you'd otherwise dig out of Slack, Google Docs and group emails. Pick a module to see what you can
            do there.
          </p>
        </div>
        <ModuleExplorer initial={toModuleId(params.module)} examples={examples} />
      </section>

      <section className={styles.section} aria-labelledby="start-heading">
        <div className={styles.sectionHead}>
          <p className="gso-pagehead__eyebrow">Get started</p>
          <h2 id="start-heading" className="heading-1">
            Up and running in a minute
          </h2>
        </div>
        <ol className={styles.steps}>
          <li className={styles.step}>
            <span className={styles.stepNumber} aria-hidden="true">
              01
            </span>
            <h3 className="heading-3">Sign in with Google</h3>
            <p className={`body ${styles.stepBody}`}>
              Use your @stanford.edu Google account. Your first sign-in creates your account, and there's no password to
              remember.
            </p>
          </li>
          <li className={styles.step}>
            <span className={styles.stepNumber} aria-hidden="true">
              02
            </span>
            <h3 className="heading-3">Follow your groups</h3>
            <p className={`body ${styles.stepBody}`}>
              In Announcements, open Groups and follow the clubs you care about. Their posts show up first.
            </p>
          </li>
          <li className={styles.step}>
            <span className={styles.stepNumber} aria-hidden="true">
              03
            </span>
            <h3 className="heading-3">Start from Home</h3>
            <p className={`body ${styles.stepBody}`}>
              Today's events, the latest announcements and a link to every module, on one page.
            </p>
          </li>
        </ol>
      </section>

      <section className={styles.section} aria-labelledby="contribute-heading">
        <div className={styles.sectionHead}>
          <p className="gso-pagehead__eyebrow">Pitch in</p>
          <h2 id="contribute-heading" className="heading-1">
            It gets better with every classmate
          </h2>
          <p className={styles.sectionLede}>
            GSB OS is only as useful as what students add. A review takes two minutes and helps the next class bid.
          </p>
        </div>
        <ul className={`gso-grid gso-grid--3 ${styles.cardList}`}>
          <ContributeCard href="/academics" Icon={Star} title="Review a course">
            Rate it 1–5 and say who should take it. Reviews are shown without your name.
          </ContributeCard>
          <ContributeCard href="/academics" Icon={Lightbulb} title="Share a bidding tip">
            General advice, such as when a course clears. Don't post bid points or results.
          </ContributeCard>
          <ContributeCard href="/marketplace/new" Icon={Tag} title="Create a listing">
            Moving out or upgrading? Add up to 5 photos. Buyers reach you by Stanford email.
          </ContributeCard>
          <ContributeCard href="/rideshare/new" Icon={Car} title="Post a ride">
            Heading to SFO or Tahoe? Post a ride and split the fare with classmates.
          </ContributeCard>
          <ContributeCard href="/events/new" Icon={CalendarPlus} title="Lead a group" note="Group leaders">
            Create events with a capacity and waitlist, and post announcements to your followers.
          </ContributeCard>
          <ContributeCard
            href={`mailto:${TEAM_EMAIL}?subject=${encodeURIComponent('GSB OS feedback')}`}
            Icon={MessageSquare}
            title="Send feedback"
            external
          >
            Something broken, confusing or missing? Email the five of us who build GSB OS. Group leaders can ask us for
            access here too.
          </ContributeCard>
        </ul>
      </section>

      <section className={styles.section} aria-labelledby="privacy-heading">
        <div className={styles.sectionHead}>
          <p className="gso-pagehead__eyebrow">Your information</p>
          <h2 id="privacy-heading" className="heading-1">
            What we keep, and what we never ask for
          </h2>
        </div>
        <ul className={styles.promises}>
          <li>
            <span className={styles.disc}>
              <EyeOff aria-hidden="true" />
            </span>
            <div>
              <p className={`body ${styles.promiseTitle}`}>Reviews without your name</p>
              <p className={`body ${styles.promiseBody}`}>Reviews and bidding tips show as "MBA student", never your name.</p>
            </div>
          </li>
          <li>
            <span className={styles.disc}>
              <Mail aria-hidden="true" />
            </span>
            <div>
              <p className={`body ${styles.promiseTitle}`}>Stanford email only</p>
              <p className={`body ${styles.promiseBody}`}>
                Buyers, sellers and riders reach each other by Stanford email. Nothing else is shared.
              </p>
            </div>
          </li>
          <li>
            <span className={styles.disc}>
              <ShieldCheck aria-hidden="true" />
            </span>
            <div>
              <p className={`body ${styles.promiseTitle}`}>No grades, ever</p>
              <p className={`body ${styles.promiseBody}`}>
                We never ask for grades, GPA, bid points, phone numbers, home addresses, or payment details.{' '}
                <Link href="/privacy" className="gso-link">
                  Read the privacy page
                </Link>
              </p>
            </div>
          </li>
        </ul>
      </section>

      <section className={styles.closing} aria-labelledby="closing-heading">
        <h2 id="closing-heading" className="heading-1">
          {user ? 'Pick up where you left off' : 'See what your classmates are up to'}
        </h2>
        <p className={styles.lede}>
          {user
            ? 'Home has today\'s events and the latest from your groups.'
            : 'Sign in with your Stanford Google account. It takes less than a minute.'}
        </p>
        {user ? (
          <Link href="/" className="gso-btn gso-btn--primary">
            Go to Home
          </Link>
        ) : (
          <Link href="/sign-in" className="gso-btn gso-btn--primary">
            Sign in
          </Link>
        )}
      </section>
    </div>
  );
}

function Stars({ value }: { value: number }) {
  return (
    <span className="gso-rating">
      <span className="gso-stars" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((i) => (
          <Star key={i} className={i <= value ? 'is-on' : undefined} />
        ))}
      </span>
      <span className="app-sr-only">Rated {value} out of 5</span>
    </span>
  );
}

function EventExample({
  starts,
  ends,
  title,
  place,
  category,
  going,
  capacity,
  waitlist = 0,
}: {
  starts: Date;
  ends: Date;
  title: string;
  place: string;
  category: 'sports' | 'social';
  going: number;
  capacity: number;
  waitlist?: number;
}) {
  const label = category === 'sports' ? 'Sports' : 'Social';
  return (
    <div className={styles.example}>
      <DateBlock instant={starts} />
      <div className={styles.exampleBody}>
        <span className={styles.exampleRow}>
          <span className={`gso-chip gso-chip--${category}`}>{label}</span>
          {waitlist > 0 && <span className="gso-chip gso-chip--info gso-chip--plain">Waitlist open</span>}
        </span>
        <p className={styles.exampleTitle}>{title}</p>
        <p className={styles.exampleMeta}>
          {formatEventWhen(starts, ends)}
          {SEP}
          {place}
        </p>
        <span className={styles.meterWrap}>
          <span className={`${styles.exampleMeta} ${styles.tabular}`}>
            {going} / {capacity} going{waitlist > 0 ? `${SEP}${waitlist} on waitlist` : ''}
          </span>
          <span className={`gso-meter ${category === 'sports' ? styles.meterSports : styles.meterSocial}`} aria-hidden="true">
            <span className="gso-meter__fill" style={{ width: `${Math.round((going / capacity) * 100)}%` }} />
          </span>
        </span>
      </div>
    </div>
  );
}

function AnnouncementExample() {
  return (
    <div className={styles.example}>
      <span className={styles.disc}>
        <Megaphone aria-hidden="true" />
      </span>
      <div className={styles.exampleBody}>
        <p className={styles.exampleTitle}>Tahoe weekend sign-ups are open</p>
        <p className={styles.exampleMeta}>Posted by Outdoor Club{SEP}2 h ago</p>
      </div>
    </div>
  );
}

function RideExample({ when }: { when: Date }) {
  return (
    <div className={styles.example}>
      <span className={styles.disc}>
        <Car aria-hidden="true" />
      </span>
      <div className={styles.exampleBody}>
        <span className={styles.route}>
          <span className={styles.routeDot} aria-hidden="true" />
          <span className={styles.exampleMeta}>From the GSB</span>
          <span className={styles.routeLine} aria-hidden="true" />
          <span />
          <span className={`${styles.routeDot} ${styles.routeDotTo}`} aria-hidden="true" />
          <span className={styles.exampleTitle}>To SFO airport</span>
        </span>
        <p className={styles.exampleMeta}>
          {formatDateTime(when)}
          {SEP}Uber or Lyft
        </p>
        <span className={styles.exampleRow}>
          <span className="gso-chip gso-chip--success gso-chip--plain">2 of 4 seats left</span>
          <span className={`${styles.exampleMeta} ${styles.tabular}`}>About $80 total{SEP}$20 each if full</span>
        </span>
      </div>
    </div>
  );
}

function ContributeCard({
  href,
  Icon,
  title,
  note,
  external,
  children,
}: {
  href: string;
  Icon: typeof Star;
  title: string;
  note?: string;
  external?: boolean;
  children: ReactNode;
}) {
  const inner = (
    <>
      <span className={styles.cardTop}>
        <span className={`${styles.disc} ${styles.cardDisc}`}>
          <Icon aria-hidden="true" />
        </span>
        {note ? (
          <span className="gso-chip gso-chip--info gso-chip--plain">{note}</span>
        ) : (
          <ArrowRight className={styles.cardArrow} aria-hidden="true" />
        )}
      </span>
      <span className="gso-card__title">{title}</span>
      <span className="gso-card__meta">{children}</span>
    </>
  );
  return (
    <li>
      {external ? (
        <a href={href} className="gso-card">
          {inner}
        </a>
      ) : (
        <Link href={href} className="gso-card">
          {inner}
        </Link>
      )}
    </li>
  );
}
