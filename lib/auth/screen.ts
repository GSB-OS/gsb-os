// Screening for new passwords, ported from A10: a zxcvbn strength check, then
// a lookup in Have I Been Pwned's Pwned Passwords list.

import crypto from 'node:crypto';
import { MIN_SCORE, rateStrength } from './strength.ts';

export const PWNED_RANGE_URL = 'https://api.pwnedpasswords.com/range/';
const PWNED_TIMEOUT_MS = 5000;

type Fetch = typeof globalThis.fetch;

/**
 * How many times the password appears in the breach list (0 if not).
 *
 * k-anonymity: only the first 5 hex characters of the password's SHA-1 are
 * sent. The API answers with the suffixes of every hash sharing that prefix,
 * and the match is made here, so neither the password nor its full hash
 * leaves the server. Add-Padding makes the API mix in fake suffixes with a
 * count of 0, so the response size doesn't hint at the prefix; those count as
 * not found. Throws if the API can't be reached or answers with an error.
 */
export async function pwnedCount(password: string, { fetch = globalThis.fetch }: { fetch?: Fetch } = {}): Promise<number> {
  const hash = crypto.createHash('sha1').update(password, 'utf8').digest('hex').toUpperCase();
  const prefix = hash.slice(0, 5);
  const suffix = hash.slice(5);
  const res = await fetch(PWNED_RANGE_URL + prefix, {
    headers: { 'Add-Padding': 'true' },
    signal: AbortSignal.timeout(PWNED_TIMEOUT_MS),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`Pwned Passwords API answered ${res.status}`);
  // Each line is SUFFIX:COUNT, with \r\n line endings.
  for (const line of (await res.text()).split('\n')) {
    const [s, count] = line.trim().split(':');
    if (s === suffix) return Number(count) || 0;
  }
  return 0;
}

export type ScreenResult =
  | { ok: true; score: number }
  | { ok: false; reason: 'weak'; score: number; warning: string; suggestions: string[] }
  | { ok: false; reason: 'pwned'; count: number }
  | { ok: false; reason: 'unavailable' };

/**
 * A weak password is rejected before the breach list is asked about it at
 * all. If the breach list can't be checked, the password is refused
 * ('unavailable') rather than accepted unchecked.
 */
export async function screenPassword(
  password: string,
  { userInputs = [], fetch }: { userInputs?: string[]; fetch?: Fetch } = {},
): Promise<ScreenResult> {
  const { score, warning, suggestions } = rateStrength(password, userInputs);
  if (score < MIN_SCORE) return { ok: false, reason: 'weak', score, warning, suggestions };
  let count: number;
  try {
    count = await pwnedCount(password, { fetch });
  } catch (e) {
    console.error('Pwned Passwords check failed:', (e as Error).message);
    return { ok: false, reason: 'unavailable' };
  }
  if (count > 0) return { ok: false, reason: 'pwned', count };
  return { ok: true, score };
}
