// TEMPORARY: replace when the foundation lands (Announcements, Yerbatyr).
import { Megaphone } from 'lucide-react';
import { ComingSoon } from '@/lib/dev-stubs/ComingSoon.tsx';

export const metadata = { title: 'Announcements' };

export default function AnnouncementsPage() {
  return <ComingSoon title="Announcements" icon={Megaphone} body="Announcements from the groups you follow will show up here." />;
}
