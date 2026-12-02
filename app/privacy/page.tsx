// /privacy: what GSB OS stores, who sees it and how to delete it. Anyone can
// read it without signing in (Google asks for a public link before students
// can sign in with it). Copy follows design-system/voice-and-writing.md.
//
// Keep it true: when a module stores something new or changes who sees it,
// update its section here in the same PR.

import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Privacy',
  description: 'What GSB OS stores about you, who sees it, and how to delete it.',
};

const CONTACT = 'gsb-os-team@lists.stanford.edu';

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className="app-section" aria-labelledby={id}>
      <h2 id={id} className="heading-2">
        {title}
      </h2>
      {children}
    </section>
  );
}

export default function PrivacyPage() {
  return (
    <div className="gso-container">
      <div className="gso-pagehead">
        <div>
          <h1 className="gso-pagehead__title">Privacy</h1>
          <p className="gso-pagehead__lede">
            What GSB OS stores about you, who sees it, and how to delete it. Last updated November 30, 2026.
          </p>
        </div>
      </div>
      <div className="app-stack app-prose">
        <Section id="who" title="Who we are">
          <p className="body">
            GSB OS is a student project by five Stanford MBA students. It is not an official Stanford University or
            Stanford GSB website. Questions about your information:{' '}
            <a href={`mailto:${CONTACT}`} className="gso-link">
              {CONTACT}
            </a>
            .
          </p>
        </Section>

        <Section id="google" title="Signing in with Google">
          <p className="body">
            You sign in with your @stanford.edu Google account. Google tells us your name, your email address, and that
            the account belongs to Stanford. Google may also send basic profile details such as your photo; we don't
            keep those. We never see your password, and we can't read your email, calendar, or files.
          </p>
          <p className="body">
            We use your name and email only to create your account, sign you in, and show you to other students as
            described below. We don't sell them or use them for ads. Our use of information received from Google APIs
            follows the{' '}
            <a href="https://developers.google.com/terms/api-services-user-data-policy" className="gso-link">
              Google API Services User Data Policy
            </a>
            , including its Limited Use requirements.
          </p>
        </Section>

        <Section id="stored" title="What we store and who sees it">
          <p className="body">Only people who are signed in can see anything other students add. In detail:</p>
          <ul className="app-list body">
            <li>
              <strong>Your account:</strong> your name, Stanford email, and role (student, group leader, or admin). Your
              name and email are stored encrypted.
            </li>
            <li>
              <strong>Announcements:</strong> the groups you follow. If you lead a group, what you post and when, shown
              with your first name and last initial.
            </li>
            <li>
              <strong>Academics:</strong> the reviews and bidding tips you write, shown without your name. We store
              which account wrote them so you can edit or delete them. Your course plan stays in your browser and isn't
              sent to us.
            </li>
            <li>
              <strong>Marketplace:</strong> your listings and their photos. Any signed-in student can see your first name
              and last initial, and gets your Stanford email when they contact you about a listing.
            </li>
            <li>
              <strong>Events:</strong> the events you create and the ones you sign up for or wait for. Only the event's
              organizer and admins see who's going. Everyone else sees numbers.
            </li>
            <li>
              <strong>Rideshare:</strong> the rides you post or join, any flight and terminal you add, and when you
              joined or left. Students outside a ride see the organizer's first name and last initial. People in the
              ride see each other's full names and emails. Only you and the ride's organizer see your flight, and only
              the organizer sees who joined and left. Places, notes, fares, and flights are stored encrypted.
            </li>
          </ul>
          <p className="body">
            We never ask for grades, GPA, bid points, phone numbers, home addresses, or payment details. Please don't
            write them in listings, reviews, or notes.
          </p>
          <p className="body">
            The five of us who run the site have access to the database and to the encryption keys. We use them only to
            run and fix the site. Admins can remove posts that break the rules.
          </p>
        </Section>

        <Section id="cookies" title="Cookies">
          <p className="body">
            One cookie keeps you signed in, for up to 14 days. Another lasts up to 10 minutes while you sign in with
            Google. We don't use cookies for ads or to track you.
          </p>
        </Section>

        <Section id="companies" title="Companies that help us run the site">
          <ul className="app-list body">
            <li>
              <strong>Google</strong> signs you in.
            </li>
            <li>
              <strong>Vercel</strong> hosts the website. Like any host, it handles technical details such as your IP
              address.
            </li>
            <li>
              <strong>Neon</strong> hosts the database.
            </li>
          </ul>
          <p className="body">
            We don't sell your information or share it with anyone else, unless the law requires it. If you click “Add
            to calendar” or “Contact seller”, your own calendar or email opens, and nothing is sent until you choose to.
          </p>
        </Section>

        <Section id="delete" title="Deleting your information">
          <p className="body">
            You can delete your own listings, reviews, and tips at any time, and leave events and rides. To delete
            everything, open the account menu and choose “Delete account”. Your account, listings, photos, reviews,
            tips, event sign-ups, follows, rides you posted, and places in other rides are deleted.
          </p>
          <p className="body">
            Events you organized and announcements you posted stay up without your name. Copies may stay in database
            backups for a limited time. We otherwise keep your information until you delete it.
          </p>
          <p className="body">
            You can also stop GSB OS's access to your Google account from{' '}
            <a href="https://myaccount.google.com/connections" className="gso-link">
              your Google account settings
            </a>
            . That doesn't delete your GSB OS account.
          </p>
        </Section>

        <Section id="changes" title="Changes">
          <p className="body">If we change what we store or who sees it, we'll update this page and its date.</p>
        </Section>
      </div>
    </div>
  );
}
