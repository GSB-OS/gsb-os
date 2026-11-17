// The category's icon, centered in an empty photo box (no photo).

import { BookOpen, House, Laptop, Package, Shirt, Sofa, Ticket, type LucideIcon } from 'lucide-react';
import type { Category } from '@/lib/marketplace/validation.js';
import styles from './marketplace.module.css';

const ICONS: Record<Category, LucideIcon> = {
  furniture: Sofa,
  electronics: Laptop,
  books: BookOpen,
  clothing: Shirt,
  tickets: Ticket,
  housing: House,
  other: Package,
};

export function CategoryIcon({ category }: { category: Category }) {
  const Icon = ICONS[category];
  return (
    <div className={styles.noPhoto}>
      <Icon aria-hidden="true" />
    </div>
  );
}
