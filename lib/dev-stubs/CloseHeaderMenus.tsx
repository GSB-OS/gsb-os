'use client';
// TEMPORARY: replace when the foundation lands.
//
// The header's menus are <details>, which work without JavaScript but stay
// open across client-side navigation (the layout isn't re-rendered). This
// closes them when the page changes, a link or form inside one is used, you
// click outside, or you press Escape.

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

const OPEN = '.app-header details[open]';

function closeAll(except?: Element | null) {
  document.querySelectorAll<HTMLDetailsElement>(OPEN).forEach((d) => {
    if (d !== except) d.open = false;
  });
}

export function CloseHeaderMenus() {
  const pathname = usePathname();
  useEffect(() => closeAll(), [pathname]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const target = e.target as Element | null;
      const menu = target?.closest('.app-header details');
      if (!menu) return closeAll();
      // A link inside an open panel: close after following it.
      if (target?.closest('a') && !target.closest('summary')) closeAll();
      else closeAll(menu); // only one menu open at a time
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !document.querySelector(OPEN)) return;
      const open = document.querySelector<HTMLDetailsElement>(OPEN);
      closeAll();
      open?.querySelector('summary')?.focus();
    };
    const onSubmit = (e: SubmitEvent) => {
      if ((e.target as Element | null)?.closest('.app-header details')) closeAll();
    };
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey);
    document.addEventListener('submit', onSubmit);
    return () => {
      document.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('submit', onSubmit);
    };
  }, []);

  return null;
}
