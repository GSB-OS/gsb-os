// Category filter for the grid. Links that set ?category=, so the choice
// survives a reload and can be shared. Chips aren't clickable (Chip.md), so
// these are small buttons; the selected one is primary.

import Link from 'next/link';
import { CATEGORIES, CATEGORY_LABELS, type Category } from '@/lib/marketplace/validation.js';
import styles from './marketplace.module.css';

export function CategoryFilter({ selected }: { selected: Category | null }) {
  const options: { value: Category | null; label: string }[] = [
    { value: null, label: 'All' },
    ...CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABELS[c] })),
  ];
  return (
    <nav aria-label="Categories">
      <ul className={styles.filters}>
        {options.map(({ value, label }) => {
          const current = value === selected;
          return (
            <li key={label}>
              <Link
                href={value ? `/marketplace?category=${value}` : '/marketplace'}
                className={`gso-btn gso-btn--sm ${current ? 'gso-btn--primary' : 'gso-btn--secondary'}`}
                aria-current={current ? 'page' : undefined}
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
