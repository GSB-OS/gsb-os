// "Previous page" / "Next page" under a paged list (lib/events/queries.ts,
// PAGE_SIZES). Links, so the page is in the URL and works without
// JavaScript. Renders nothing when everything fits on one page.

import Link from 'next/link';
import type { PageInfo } from '@/lib/events/queries.ts';

export function Pager({
  info,
  hrefFor,
  label,
}: {
  info: PageInfo;
  /** The URL for page `n`. */
  hrefFor: (n: number) => string;
  /** What's being paged, for screen readers: "Upcoming events pages". */
  label: string;
}) {
  if (info.page === 1 && !info.hasMore) return null;
  return (
    <nav aria-label={label} className="app-actions">
      {info.page > 1 && (
        <Link href={hrefFor(info.page - 1)} className="gso-btn gso-btn--secondary">
          Previous page
        </Link>
      )}
      <span className="gso-help app-tabular" aria-current="page">
        Page {info.page}
      </span>
      {info.hasMore && (
        <Link href={hrefFor(info.page + 1)} className="gso-btn gso-btn--secondary">
          Next page
        </Link>
      )}
    </nav>
  );
}
