'use client';

// "Copy link" on a listing page, for sharing a listing in a class chat.
// Copies this page's address (without ?done= or ?photo=), then says so for a
// few seconds. Falls back to selecting nothing and saying it didn't work.

import { useState } from 'react';
import { Check, Link2 } from 'lucide-react';

export function CopyLinkButton({ path }: { path: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  async function copy() {
    try {
      await navigator.clipboard.writeText(new URL(path, window.location.origin).href);
      setState('copied');
    } catch {
      setState('failed');
    }
    setTimeout(() => setState('idle'), 3000);
  }
  return (
    <button type="button" className="gso-btn gso-btn--secondary" onClick={copy} aria-live="polite">
      {state === 'copied' ? <Check aria-hidden="true" /> : <Link2 aria-hidden="true" />}
      {state === 'copied' ? 'Link copied' : state === 'failed' ? "Couldn't copy. Copy the address bar" : 'Copy link'}
    </button>
  );
}
