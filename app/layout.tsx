// The shared root layout (foundation): fonts, the global stylesheet,
// SiteHeader and SiteFooter. The skip link comes first so keyboard and screen
// reader users can jump past the header to the page (WCAG 2.4.1).

import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { connection } from 'next/server';
import { Source_Sans_3, Source_Serif_4 } from 'next/font/google';
import { SiteHeader } from '@/components/layout/SiteHeader.tsx';
import { SiteFooter } from '@/components/layout/SiteFooter.tsx';
import './globals.css';

// Stanford's typefaces, self-hosted by next/font and exposed as the
// design-system's --font-sans and --font-serif.
const sans = Source_Sans_3({ subsets: ['latin'], variable: '--font-sans' });
const serif = Source_Serif_4({ subsets: ['latin'], weight: '600', variable: '--font-serif' });

export const metadata: Metadata = {
  title: { default: 'GSB OS', template: '%s · GSB OS' },
  description: 'A student-built website for Stanford MBA students.',
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Every page renders on demand, so each one gets the per-request CSP nonce
  // from proxy.ts. A page built ahead of time would have scripts with no
  // nonce, and the browser would block them.
  await connection();
  return (
    <html lang="en">
      <body className={`gso-root ${sans.variable} ${serif.variable}`}>
        <a href="#main" className="app-skip">
          Skip to main content
        </a>
        <SiteHeader />
        <main id="main" tabIndex={-1} className="app-main">
          {children}
        </main>
        <SiteFooter />
      </body>
    </html>
  );
}
