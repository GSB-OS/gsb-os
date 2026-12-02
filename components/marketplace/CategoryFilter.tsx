// Category tabs for the grid, in the segmented Tabs pattern Academics uses
// (design-system/components/Tabs.md). Links that set ?category= and keep the
// search, so the choice survives a reload and can be shared. On a phone the
// row scrolls sideways instead of wrapping.

import Link from 'next/link';
import { CATEGORIES, CATEGORY_LABELS, type Category } from '@/lib/marketplace/validation.js';
import styles from './marketplace.module.css';

/** The grid's URL for a category, search and page. */
export function gridHref({
  category,
  query,
  before = null,
}: {
  category: Category | null;
  query: string | null;
  before?: string | null;
}): string {
  const params = new URLSearchParams();
  if (query) params.set('q', query);
  if (category) params.set('category', category);
  if (before) params.set('before', before);
  const qs = params.toString();
  return qs ? `/marketplace?${qs}` : '/marketplace';
}

export function CategoryFilter({ selected, query }: { selected: Category | null; query: string | null }) {
  const options: { value: Category | null; label: string }[] = [
    { value: null, label: 'All' },
    ...CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABELS[c] })),
  ];
  return (
    <nav aria-label="Categories" className={styles.tabsScroll}>
      <div className="gso-tabs">
        {options.map(({ value, label }) => (
          <Link
            key={label}
            href={gridHref({ category: value, query })}
            aria-current={value === selected ? 'page' : undefined}
          >
            {label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
