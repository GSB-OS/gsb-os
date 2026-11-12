// TEMPORARY: replace when the foundation lands.
//
// Stand-in root layout: fonts, the global stylesheet, SiteHeader and
// SiteFooter. The foundation owner's shared layout replaces it.

import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Source_Sans_3, Source_Serif_4 } from 'next/font/google';
import { SiteHeader } from '@/lib/dev-stubs/SiteHeader.tsx';
import { SiteFooter } from '@/lib/dev-stubs/SiteFooter.tsx';
import './globals.css';

// Stanford's typefaces, self-hosted by next/font and exposed as the
// design-system's --font-sans and --font-serif.
const sans = Source_Sans_3({ subsets: ['latin'], variable: '--font-sans' });
const serif = Source_Serif_4({ subsets: ['latin'], weight: '600', variable: '--font-serif' });

export const metadata: Metadata = {
  title: { default: 'GSB OS', template: '%s · GSB OS' },
  description: 'A student-built website for Stanford MBA students.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className={`gso-root ${sans.variable} ${serif.variable}`}>
        <SiteHeader />
        <main>{children}</main>
        <SiteFooter />
      </body>
    </html>
  );
}
