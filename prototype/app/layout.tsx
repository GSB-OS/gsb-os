import type { Metadata } from "next";
import Link from "next/link";
import { Source_Sans_3, Source_Serif_4 } from "next/font/google";
import "./globals.css";

const sans = Source_Sans_3({ subsets: ["latin"], variable: "--font-sans-loaded", weight: ["400", "600", "700"] });
const serif = Source_Serif_4({ subsets: ["latin"], variable: "--font-serif-loaded", weight: ["600"] });

export const metadata: Metadata = {
  title: { default: "GSB OS", template: "%s · GSB OS" },
  description: "Student-built site for Stanford MBA students (prototype).",
};

const NAV = [
  { href: "/", label: "Home", live: false },
  { href: "/announcements", label: "Announcements", live: false },
  { href: "/academics", label: "Academics", live: true },
  { href: "/events", label: "Events", live: false },
  { href: "/marketplace", label: "Marketplace", live: false },
  { href: "/rideshare", label: "Rideshare", live: false },
];

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${sans.variable} ${serif.variable}`}>
      <body
        className="gso-root"
        style={{
          // Prefer the self-hosted next/font files, fall back to the token stacks.
          ["--font-sans" as string]: `var(--font-sans-loaded), "Source Sans 3", system-ui, sans-serif`,
          ["--font-serif" as string]: `var(--font-serif-loaded), "Source Serif 4", Georgia, serif`,
        }}
      >
        <div className="gso-band" />
        <div className="proto-banner">
          <div className="gso-container row" style={{ width: "100%" }}>
            <strong>Prototype for the Week 8 checkpoint.</strong>
            <span>Runs locally, no login yet.</span>
            <span className="badge-live">Working</span>
            <span className="badge-placeholder">Placeholder</span>
          </div>
        </div>
        <header className="gso-header">
          <div className="gso-container gso-header__inner">
            <Link href="/" className="gso-brand">
              <span className="gso-wordmark">GSB OS</span>
            </Link>
            <nav className="gso-nav" aria-label="Main">
              {NAV.map((n) => (
                <Link key={n.href} href={n.href} className={n.live ? undefined : "nav-placeholder"}>
                  {n.label}
                </Link>
              ))}
            </nav>
          </div>
        </header>
        <main className="gso-container">{children}</main>
        <footer className="gso-footer">
          <div className="gso-container gso-footer__inner">
            <p>
              GSB OS is a student project, not an official Stanford or GSB site. Course evaluations and comments are
              Stanford-internal and will only be shown behind Stanford login.
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
