// TEMPORARY: replace when the foundation lands.
//
// Stand-in for the shared SiteFooter (design-system/components/SiteFooter.md).
// The Feedback (team mailto) and Privacy links are left out until the team
// address and the privacy page exist.

export function SiteFooter() {
  return (
    <footer className="gso-footer">
      <div className="gso-container gso-footer__inner">
        <p>
          GSB OS is a student project for Stanford MBA students. It is not an official Stanford University or Stanford
          GSB website.
        </p>
      </div>
    </footer>
  );
}
