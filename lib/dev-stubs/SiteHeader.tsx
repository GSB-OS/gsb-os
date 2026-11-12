// TEMPORARY: replace when the foundation lands.
//
// Stand-in for the shared SiteHeader (design-system/components/SiteHeader.md):
// the cardinal band, the GSB logo and "GSB OS" linking home, the nav, and the
// account menu (here, the dev-only test user switcher). Below 768px the nav
// moves into a menu panel; it uses <details>, so it works without JavaScript.

import Link from 'next/link';
import { Menu } from 'lucide-react';
import gsbLogo from '../../design-system/logos/gsb-logo.svg';
import { NavLinks } from './NavLinks.tsx';
import { TestUserMenu } from './TestUserMenu.tsx';
import { CloseHeaderMenus } from './CloseHeaderMenus.tsx';

export function SiteHeader() {
  return (
    <div className="app-header">
      <CloseHeaderMenus />
      <div className="gso-band" />
      <header className="gso-header">
        <div className="gso-container gso-header__inner">
          <Link href="/" className="gso-brand">
            {/* The logo has dark text and there's no reversed version yet, so dark mode hides it. */}
            <img
              className="app-brand-logo"
              src={gsbLogo.src}
              width={gsbLogo.width}
              height={gsbLogo.height}
              alt="Stanford Graduate School of Business"
            />
            <span className="gso-brand__divider app-brand-logo" aria-hidden="true" />
            <span className="gso-wordmark">GSB OS</span>
          </Link>
          <nav className="gso-nav" aria-label="Main">
            <NavLinks />
          </nav>
          <div className="gso-header__end">
            <TestUserMenu />
            <details className="app-menu">
              <summary className="gso-btn gso-btn--ghost gso-btn--icon gso-menu-btn" aria-label="Open menu">
                <Menu aria-hidden="true" />
              </summary>
              <nav className="app-menu__panel" aria-label="Main">
                <div className="gso-container app-menu__links">
                  <NavLinks />
                </div>
              </nav>
            </details>
          </div>
        </div>
      </header>
    </div>
  );
}
