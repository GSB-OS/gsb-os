// TEMPORARY: replace when the foundation lands (Home dashboard, Yerbatyr).
import { House } from 'lucide-react';
import { ComingSoon } from '@/lib/dev-stubs/ComingSoon.tsx';

export default function HomePage() {
  return <ComingSoon title="Home" icon={House} body="Today's events, the latest announcements, and quick links will show up here." />;
}
