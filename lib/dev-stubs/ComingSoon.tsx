// TEMPORARY: replace when the foundation lands.
//
// Placeholder page for a section another teammate owns. Each owner replaces
// their own route's page; this file goes away when the last one does.
// Like every page, it needs a signed-in student.

import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';
import { requireUser } from '@/lib/auth/index.ts';

export async function ComingSoon({ title, icon: Icon, body }: { title: string; icon: LucideIcon; body: string }) {
  await requireUser();
  return (
    <div className="gso-container">
      <div className="gso-pagehead">
        <div>
          <h1 className="gso-pagehead__title">{title}</h1>
        </div>
      </div>
      <div className="gso-empty">
        <Icon aria-hidden="true" />
        <h2 className="gso-empty__title">Coming soon</h2>
        <p className="gso-empty__body">{body}</p>
        <Link href="/events" className="gso-btn gso-btn--secondary">
          Browse events
        </Link>
      </div>
    </div>
  );
}
