// Why a sign-up link didn't work, in plain words (#42). Server-safe: no hooks.

import { TriangleAlert } from 'lucide-react';
import type { LinkState } from '@/lib/auth/verification.ts';

const COPY: Record<Exclude<LinkState, 'ok'>, { title: string; body: string }> = {
  expired: {
    title: 'This link has expired',
    body: 'Sign-up links work for 30 minutes. Send yourself a new one with the same email.',
  },
  used: {
    title: 'This link has already been used',
    body: 'Each link works once. If you finished signing up, sign in. If not, send yourself a new link.',
  },
  unknown: {
    title: "This link doesn't work",
    body: 'It may be cut short or more than a day old. Copy the whole link from the email, or send yourself a new one.',
  },
};

export function LinkProblem({ state }: { state: Exclude<LinkState, 'ok'> }) {
  const { title, body } = COPY[state];
  return (
    <div className="gso-alert gso-alert--warning" role="alert">
      <TriangleAlert aria-hidden="true" />
      <div>
        <p className="gso-alert__title">{title}</p>
        <p className="gso-alert__body">{body}</p>
      </div>
    </div>
  );
}
