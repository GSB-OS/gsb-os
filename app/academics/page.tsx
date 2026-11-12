// TEMPORARY: replace when the foundation lands (Academics, Bruno).
import { BookOpen } from 'lucide-react';
import { ComingSoon } from '@/lib/dev-stubs/ComingSoon.tsx';

export const metadata = { title: 'Academics' };

export default function AcademicsPage() {
  return (
    <ComingSoon
      title="Academics"
      icon={BookOpen}
      body="The course catalog, reviews, professor pages, and bidding tips will show up here."
    />
  );
}
