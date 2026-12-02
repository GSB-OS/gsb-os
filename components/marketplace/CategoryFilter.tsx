// Category tabs for the grid, in the segmented Tabs pattern Academics uses
// (design-system/components/Tabs.md). Links that set ?category= and keep the
// search and sort, so the choice survives a reload and can be shared. Each
// tab shows how many listings it has. On a phone the row scrolls sideways
// instead of wrapping.

import Link from 'next/link';
import { CATEGORIES, CATEGORY_LABELS, type Category, type Sort } from '@/lib/marketplace/validation.js';
import styles from './marketplace.module.css';

/** The grid's URL for a category, search, sort and page. */
export function gridHref({
  category,
  query,
  sort = 'newest',
  page = 1,
}: {
  category: Category | null;
  query: string | null;
  sort?: Sort;
  /** Numbered page of the grid; page 1 isn't written in the URL. */
  page?: number;
}): string {
  const params = new URLSearchParams();
  if (query) params.set('q', query);
  if (category) params.set('category', category);
  if (sort !== 'newest') params.set('sort', sort);
  if (page > 1) params.set('page', String(page));
  const qs = params.toString();
  return qs ? `/marketplace?${qs}` : '/marketplace';
}

export function CategoryFilter({
  selected,
  query,
  sort = 'newest',
  counts,
}: {
  selected: Category | null;
  query: string | null;
  sort?: Sort;
  counts?: Record<Category, number>;
}) {
  const total = counts ? Object.values(counts).reduce((a, b) => a + b, 0) : null;
  const options: { value: Category | null; label: string; count: number | null }[] = [
    { value: null, label: 'All', count: total },
    ...CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABELS[c], count: counts ? counts[c] : null })),
  ];
  return (
    <nav aria-label="Categories" className={styles.tabsScroll}>
      <div className="gso-tabs">
        {options.map(({ value, label, count }) => (
          <Link
            key={label}
            href={gridHref({ category: value, query, sort })}
            aria-current={value === selected ? 'page' : undefined}
          >
            {label}
            {count !== null && (
              <span className={styles.tabCount}>
                <span className={styles.visuallyHidden}>, </span>
                {count}
                <span className={styles.visuallyHidden}> {count === 1 ? 'listing' : 'listings'}</span>
              </span>
            )}
          </Link>
        ))}
      </div>
    </nav>
  );
}

/** Sort links next to the result count: newest first, or by price. */
export function SortLinks({ category, query, sort }: { category: Category | null; query: string | null; sort: Sort }) {
  const options: { value: Sort; label: string }[] = [
    { value: 'newest', label: 'Newest' },
    { value: 'price-low', label: 'Lowest price' },
    { value: 'price-high', label: 'Highest price' },
  ];
  return (
    <nav aria-label="Sort listings" className={styles.sort}>
      <span className={`body-sm ${styles.nowrap}`}>Sort by</span>
      <div className="gso-tabs">
        {options.map(({ value, label }) => (
          <Link key={value} href={gridHref({ category, query, sort: value })} aria-current={value === sort ? 'page' : undefined}>
            <span className={styles.nowrap}>{label}</span>
          </Link>
        ))}
      </div>
    </nav>
  );
}
