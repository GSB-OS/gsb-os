// Shown on the catalog and course pages when this database has no Academics
// course data yet (a fresh dev or preview database). Explains how to load it
// instead of an empty catalog, a 404 or a stack trace.

import { GraduationCap } from 'lucide-react';

export default function DataMissing() {
  return (
    <div className="gso-empty" style={{ marginTop: 'var(--space-6)' }}>
      <GraduationCap aria-hidden="true" />
      <h1 className="gso-empty__title">Course data isn&apos;t loaded yet</h1>
      <p className="gso-empty__body">
        This database has no Academics courses. Run <code>npm run academics:load</code> in the project folder to load
        them, then reload this page.
      </p>
    </div>
  );
}
