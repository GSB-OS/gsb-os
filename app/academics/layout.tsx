// Academics section: its scoped stylesheet and page container. Each page checks
// the session itself (requireUser), as lib/auth recommends, because a layout
// isn't re-rendered on every navigation.

import type { ReactNode } from 'react';
import './academics.css';

export default function AcademicsLayout({ children }: { children: ReactNode }) {
  return <div className="acad gso-container">{children}</div>;
}
