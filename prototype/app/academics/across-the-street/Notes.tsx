// Notes shown on every across-the-street page.

const InfoIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
    <circle cx="12" cy="12" r="9" /><path d="M12 8h.01M11 12h1v4h1" />
  </svg>
);

/** Carta data is Stanford-internal, like the GSB evaluations. */
export function CartaNote() {
  return (
    <div className="gso-alert gso-alert--warning" role="note">
      <InfoIcon />
      <div>
        <p className="gso-alert__title">Carta ratings and reviews are Stanford-internal</p>
        <p className="gso-alert__body">
          They come from Carta, which only signed-in Stanford students can see. GSB OS will show them only to
          students signed in with a Stanford email, so this prototype runs locally until the shared sign-in is live.
        </p>
      </div>
    </div>
  );
}

/** How ATS units count toward the MBA (MyGSB academic policies and the GSB survival guide). */
export function UnitsNote() {
  return (
    <div className="gso-alert gso-alert--info" role="note">
      <InfoIcon />
      <div>
        <p className="gso-alert__title">How ATS units count</p>
        <p className="gso-alert__body">
          Up to 10 across-the-street units count toward the 90 you need to graduate, and courses numbered under 100
          don&apos;t count at all. Take ATS courses for a letter grade. The grade doesn&apos;t enter your GSB GPA, and
          pass/fail uses up your 10-unit pass/fail allowance. Check the current MBA bulletin before you plan around it.
        </p>
      </div>
    </div>
  );
}
