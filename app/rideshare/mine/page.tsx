// /rideshare/mine: My rides. Three views of one list, so Tabs
// (design-system/components/Tabs.md) with the view in the URL
// (?tab=posted|joined|past): rides you posted, rides you joined, and recent
// past rides.

import type { Metadata } from 'next';
import Link from 'next/link';
import { Car, History, Plus, Users } from 'lucide-react';
import type { ReactNode } from 'react';
import { currentUser, getDb } from '@/lib/rideshare/foundation.ts';
import { getMyRides, type MyRides } from '@/lib/rideshare/store.ts';
import { RideCard } from '@/components/rideshare/RideCard.tsx';
import { RideshareNav } from '@/components/rideshare/RideshareNav.tsx';
import { Alert, PageHeader, SignedOut } from '@/components/rideshare/ui.tsx';

export const metadata: Metadata = { title: 'My rides' };
export const dynamic = 'force-dynamic';

const TABS = [
  { key: 'posted', label: 'Posted' },
  { key: 'joined', label: 'Joined' },
  { key: 'past', label: 'Past' },
] as const;
type Tab = (typeof TABS)[number]['key'];

async function load(): Promise<{ state: 'ok'; mine: MyRides } | { state: 'signed-out' } | { state: 'error' }> {
  try {
    const user = await currentUser();
    if (!user) return { state: 'signed-out' };
    return { state: 'ok', mine: await getMyRides(await getDb(), user, { now: new Date() }) };
  } catch (e) {
    console.error('Loading /rideshare/mine failed:', e);
    return { state: 'error' };
  }
}

export default async function MyRidesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const tab: Tab = TABS.some((t) => t.key === query.tab) ? (query.tab as Tab) : 'posted';
  const result = await load();
  return (
    <div className="gso-container">
      <PageHeader
        title="My rides"
        lede="Rides you posted or joined."
        actions={
          <Link href="/rideshare/new" className="gso-btn gso-btn--primary">
            <Plus aria-hidden="true" />
            Post a ride
          </Link>
        }
      />
      {result.state === 'signed-out' && <SignedOut />}
      {result.state === 'error' && (
        <Alert variant="error" title="We couldn't load your rides">
          Try again in a minute.
        </Alert>
      )}
      {result.state === 'ok' && (
        <div className="app-stack app-stack--tight">
          <RideshareNav current="mine" />
          <div>
            <nav className="gso-tabs" aria-label="My rides">
              {TABS.map((t) => (
                <Link key={t.key} href={`/rideshare/mine?tab=${t.key}`} aria-current={t.key === tab ? 'page' : undefined}>
                  {t.label}
                  <span className="app-sr-only"> ({result.mine[t.key].length})</span>
                </Link>
              ))}
            </nav>
          </div>
          <h2 className="app-sr-only">{TABS.find((t) => t.key === tab)!.label}</h2>
          {result.mine[tab].length > 0 ? (
            <div className="gso-grid gso-grid--3">
              {result.mine[tab].map((ride) => (
                <RideCard key={ride.id} ride={ride} />
              ))}
            </div>
          ) : (
            EMPTY[tab]
          )}
        </div>
      )}
    </div>
  );
}

const EMPTY: Record<Tab, ReactNode> = {
  posted: (
    <Empty icon={<Car aria-hidden="true" />} title="You haven't posted a ride yet" body="Heading to SFO? Post a ride and split the cost." />
  ),
  joined: (
    <Empty
      icon={<Users aria-hidden="true" />}
      title="You haven't joined any rides"
      body="Browse upcoming rides to find one going your way."
      action={{ href: '/rideshare', label: 'Browse rides' }}
    />
  ),
  past: <Empty icon={<History aria-hidden="true" />} title="No past rides" body="Rides you've been in show up here after they leave." />,
};

function Empty({ icon, title, body, action }: { icon: ReactNode; title: string; body: string; action?: { href: string; label: string } }) {
  return (
    <div className="gso-empty">
      {icon}
      <h3 className="gso-empty__title">{title}</h3>
      <p className="gso-empty__body">{body}</p>
      {action && (
        <Link href={action.href} className="gso-btn gso-btn--secondary">
          {action.label}
        </Link>
      )}
    </div>
  );
}
