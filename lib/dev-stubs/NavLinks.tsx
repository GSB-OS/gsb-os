'use client';
// TEMPORARY: replace when the foundation lands.
//
// Nav links with aria-current="page" on the current section. Used by the
// desktop nav and the phone menu panel.

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { NAV_LINKS } from './nav.ts';

export function NavLinks() {
  const pathname = usePathname();
  const isCurrent = (href: string) => (href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`));
  return NAV_LINKS.map(({ href, label }) => (
    <Link key={href} href={href} aria-current={isCurrent(href) ? 'page' : undefined}>
      {label}
    </Link>
  ));
}
