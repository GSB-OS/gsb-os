// The shared SiteFooter (design-system/components/SiteFooter.md).
// The Feedback (team mailto) link is left out for now.

import Link from 'next/link';

export function SiteFooter() {
  return (
    <footer className="gso-footer">
      <div className="gso-container gso-footer__inner">
        <p>
          GSB OS is a student project for Stanford MBA students. It is not an official Stanford University or Stanford
          GSB website.
        </p>
        <nav aria-label="Footer">
          <Link href="/privacy" className="gso-link">
            Privacy
          </Link>
        </nav>
        <p className="gso-footer__mark">GSB OS · Built by MBA students</p>
      </div>
    </footer>
  );
}
