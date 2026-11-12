// TEMPORARY: replace when the foundation lands (Rideshare, Wakaba).
import { Car } from 'lucide-react';
import { ComingSoon } from '@/lib/dev-stubs/ComingSoon.tsx';

export const metadata = { title: 'Rideshare' };

export default function RidesharePage() {
  return <ComingSoon title="Rideshare" icon={Car} body="Rides to the airport, Tahoe, and off-campus events will show up here." />;
}
