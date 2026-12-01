// The trail above a Marketplace page's title, like Academics' "Course catalog / FINANCE 333":
// links for the pages above, then this page as plain text.

import Link from 'next/link';
import { Fragment } from 'react';
import styles from './marketplace.module.css';

export function Crumbs({ trail, current }: { trail: { href: string; label: string }[]; current: string }) {
  return (
    <nav aria-label="Breadcrumb" className={styles.crumbs}>
      <p className="body-sm">
        {trail.map(({ href, label }) => (
          <Fragment key={href}>
            <Link href={href} className="gso-link">
              {label}
            </Link>
            {' / '}
          </Fragment>
        ))}
        <span aria-current="page">{current}</span>
      </p>
    </nav>
  );
}
