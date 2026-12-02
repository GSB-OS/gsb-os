// The shared SiteHeader (design-system/components/SiteHeader.md): the cardinal
// band, the GSB logo and "GSB OS" linking home, the nav, and the account menu.
// Below 992px (bp-lg) the nav moves into a menu panel; it uses <details>, so it works
// without JavaScript. Signed-out visitors (sign-in and sign-up pages) see no
// nav, since every section needs a signed-in student.

import Link from 'next/link';
import { Menu } from 'lucide-react';
import gsbLogo from '../../design-system/logos/gsb-logo.svg';
import { NavLinks } from './NavLinks.tsx';
import { AccountMenu } from './AccountMenu.tsx';
import { CloseHeaderMenus } from './CloseHeaderMenus.tsx';
import { currentUser } from '@/lib/auth/index.ts';

export async function SiteHeader() {
  const signedIn = !!(await currentUser().catch(() => null));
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
            <span className="gso-wordmark">
              GSB<span className="gso-wordmark__rule" aria-hidden="true" /> <span className="gso-wordmark__os">OS</span>
            </span>
          </Link>
          {signedIn && (
            <nav className="gso-nav" aria-label="Main">
              <NavLinks />
            </nav>
          )}
          <div className="gso-header__end">
            <AccountMenu />
            {signedIn && (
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
            )}
          </div>
        </div>
      </header>
    </div>
  );
}
