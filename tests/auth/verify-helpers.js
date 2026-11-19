// Test helpers for the sign-up email link (#42). Not a test file itself.
import assert from 'node:assert/strict';

import { signUp } from '../../lib/auth/accounts.ts';
import { completeVerification } from '../../lib/auth/verification.ts';

/** The token in a verification email's link. */
export const tokenFrom = (mail) => new URL(mail.link).searchParams.get('token');

/**
 * Signs up and opens the emailed link with the same password, as a student
 * would. Returns completeVerification's result: { ok: true, user }.
 */
export async function signUpVerified(db, input, opts = {}) {
  const r = await signUp(db, input, opts);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.mail?.kind, 'verify');
  const v = await completeVerification(db, { token: tokenFrom(r.mail), password: input.password }, { now: opts.now });
  assert.equal(v.ok, true, JSON.stringify(v));
  return v;
}
