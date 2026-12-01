// "Sign in with Google" for Stanford accounts, with OpenID Connect (issue
// #127, and the recommended fix for SA-02).
//
// @stanford.edu accounts are Google Workspace accounts, so Google can vouch
// for who owns an address: the student signs in with Google and Google tells
// us, signed, who they are. Only accounts Google says belong to stanford.edu
// are accepted.
//
// Authorization code flow with PKCE, state and nonce. No library: two fetches
// and Node's crypto. No Next.js here: the routes in app/auth/ handle cookies
// and redirects, and the tests replace fetch with a fake.

import crypto from 'node:crypto';
import { safeNextPath } from './cookie.ts';
import { isStanfordEmail, localPartProblem, normalizeEmail } from './email.ts';

type Fetch = typeof globalThis.fetch;
export type GoogleEnv = Record<string, string | undefined>;

export const AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
export const TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const KEYS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

export const CALLBACK_PATH = '/auth/callback';
/** The Google Workspace domain an account must belong to (the hd claim). */
export const HOSTED_DOMAIN = 'stanford.edu';

/** The cookie that ties Google's answer to the browser that asked. */
export const OAUTH_COOKIE = 'gsb_oauth';
export const OAUTH_TTL_MS = 10 * 60 * 1000;

const TIMEOUT_MS = 10_000;
/** How far apart our clock and Google's may be. */
const SKEW_MS = 60_000;
const LOCAL_BASES = ['http://127.0.0.1:3000', 'http://localhost:3000'];

// ---- Configuration ----

/**
 * This site's own address for Google's redirect, or null if there isn't one
 * we can trust. Never taken from the Host header, which the client controls,
 * except to choose between the two local addresses in development.
 *
 * APP_URL wins. Otherwise production uses Vercel's production domain.
 * Previews get null: their addresses change and aren't registered with Google.
 */
export function siteBase(env: GoogleEnv = process.env, requestOrigin?: string): string | null {
  const deployed = !!env.VERCEL || !!env.VERCEL_ENV || env.NODE_ENV === 'production';
  if (env.APP_URL) {
    try {
      const url = new URL(env.APP_URL);
      if (url.protocol === 'https:' || (!deployed && url.protocol === 'http:')) return url.origin;
    } catch {
      // A broken APP_URL must not silently become some other address.
    }
    return null;
  }
  if (env.VERCEL_ENV === 'production' && env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  if (deployed) return null;
  return requestOrigin && LOCAL_BASES.includes(requestOrigin) ? requestOrigin : LOCAL_BASES[0];
}

export type GoogleConfig = { clientId: string; clientSecret: string; base: string };

/** Everything needed to sign in with Google, or null where it isn't set up. */
export function googleConfig(env: GoogleEnv = process.env, requestOrigin?: string): GoogleConfig | null {
  const base = siteBase(env, requestOrigin);
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !base) return null;
  return { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET, base };
}

// ---- Starting: the redirect to Google ----

export type OAuthAttempt = { state: string; nonce: string; verifier: string; next: string; issuedAt: number };

const random = () => crypto.randomBytes(32).toString('base64url');

/** A new attempt to sign in, and where to send the browser. */
export function startSignIn(
  config: GoogleConfig,
  next: unknown,
  { now = new Date() }: { now?: Date } = {},
): { attempt: OAuthAttempt; url: string } {
  const attempt = { state: random(), nonce: random(), verifier: random(), next: safeNextPath(next), issuedAt: now.getTime() };
  const url = new URL(AUTHORIZE_URL);
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.base + CALLBACK_PATH,
    response_type: 'code',
    scope: 'openid email profile',
    state: attempt.state,
    nonce: attempt.nonce,
    code_challenge: crypto.createHash('sha256').update(attempt.verifier).digest('base64url'),
    code_challenge_method: 'S256',
    // Only a hint for Google's account chooser. The hd claim is the check.
    hd: HOSTED_DOMAIN,
    prompt: 'select_account',
  }).toString();
  return { attempt, url: url.toString() };
}

export const encodeAttempt = (a: OAuthAttempt): string => Buffer.from(JSON.stringify(a)).toString('base64url');

/** The attempt in the cookie, or null if it's missing, broken or over 10 minutes old. */
export function decodeAttempt(raw: string | undefined, { now = new Date() }: { now?: Date } = {}): OAuthAttempt | null {
  if (!raw || raw.length > 4096) return null;
  try {
    const a = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as Partial<OAuthAttempt>;
    for (const v of [a.state, a.nonce, a.verifier]) {
      if (typeof v !== 'string' || !/^[\w-]{43}$/.test(v)) return null;
    }
    if (typeof a.issuedAt !== 'number') return null;
    const age = now.getTime() - a.issuedAt;
    if (age > OAUTH_TTL_MS || age < -SKEW_MS) return null;
    return { state: a.state!, nonce: a.nonce!, verifier: a.verifier!, issuedAt: a.issuedAt, next: safeNextPath(a.next) };
  } catch {
    return null;
  }
}

const same = (a: string, b: string): boolean => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

// ---- Finishing: Google's answer ----

/** Why a sign-in didn't work. The sign-in page shows GOOGLE_MESSAGES for it. */
export type GoogleProblem = 'cancelled' | 'expired' | 'not_stanford' | 'unavailable';

export const GOOGLE_MESSAGES: Record<GoogleProblem, string> = {
  cancelled: "You didn't finish signing in with Google. Try again.",
  expired: 'That sign-in took too long or was already used. Try again.',
  not_stanford: "Use your @stanford.edu Google account. Other Google accounts can't sign in to GSB OS.",
  unavailable: "We couldn't sign you in with Google. Try again in a minute.",
};

/** What the sign-in page shows for ?google=..., or null for anything unknown. */
export function googleMessage(code: unknown): string | null {
  return typeof code === 'string' && Object.hasOwn(GOOGLE_MESSAGES, code) ? GOOGLE_MESSAGES[code as GoogleProblem] : null;
}

export type GoogleIdentity = { email: string; name: string };
export type GoogleResult = { ok: true; identity: GoogleIdentity; next: string } | { ok: false; problem: GoogleProblem };

/**
 * Checks Google's answer and returns who signed in.
 * `attempt` is the one from this browser's cookie (decodeAttempt).
 */
export async function finishSignIn(
  config: GoogleConfig,
  attempt: OAuthAttempt | null,
  params: URLSearchParams,
  { fetch = globalThis.fetch, now = new Date() }: { fetch?: Fetch; now?: Date } = {},
): Promise<GoogleResult> {
  // State first: an answer this browser didn't ask for is never looked at.
  if (!attempt || !same(params.get('state') ?? '', attempt.state)) return { ok: false, problem: 'expired' };
  const code = params.get('code');
  if (params.get('error') || !code || code.length > 2048) return { ok: false, problem: 'cancelled' };

  let claims: Claims;
  try {
    const idToken = await redeemCode(config, code, attempt.verifier, fetch);
    claims = await verifyIdToken(idToken, { clientId: config.clientId, nonce: attempt.nonce, fetch, now });
  } catch (e) {
    // The message only names the step: never a token, code or address.
    console.error('Google sign-in failed:', (e as Error).message);
    return { ok: false, problem: 'unavailable' };
  }
  const identity = stanfordIdentity(claims);
  return identity ? { ok: true, identity, next: attempt.next } : { ok: false, problem: 'not_stanford' };
}

async function redeemCode(config: GoogleConfig, code: string, verifier: string, fetch: Fetch): Promise<string> {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: config.base + CALLBACK_PATH,
      code_verifier: verifier,
    }).toString(),
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: 'no-store',
    redirect: 'error',
  });
  if (!res.ok) throw new Error(`the token endpoint answered ${res.status}`);
  const body = (await res.json()) as { id_token?: unknown };
  if (typeof body.id_token !== 'string') throw new Error('no ID token in the answer');
  return body.id_token;
}

export type Claims = {
  iss?: unknown; aud?: unknown; azp?: unknown; exp?: unknown; iat?: unknown; nonce?: unknown;
  email?: unknown; email_verified?: unknown; hd?: unknown; name?: unknown;
};

/** One base64url JSON piece of a JWT. The error never includes what was in it. */
function part(piece: string): Record<string, unknown> {
  try {
    return JSON.parse(Buffer.from(piece, 'base64url').toString('utf8')) as Record<string, unknown>;
  } catch {
    throw new Error('the ID token is not valid JSON');
  }
}

/** The ID token's claims, after checking its signature and that it's for us, now, and this attempt. Throws otherwise. */
export async function verifyIdToken(
  token: string,
  { clientId, nonce, fetch, now }: { clientId: string; nonce: string; fetch: Fetch; now: Date },
): Promise<Claims> {
  const pieces = token.split('.');
  if (pieces.length !== 3) throw new Error('the ID token is not a JWT');
  const header = part(pieces[0]);
  // Fixed, never taken from the token: "none" or HS256 must not work.
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') throw new Error('the ID token has the wrong algorithm');

  const res = await fetch(KEYS_URL, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: 'no-store', redirect: 'error' });
  if (!res.ok) throw new Error(`the key endpoint answered ${res.status}`);
  const { keys } = (await res.json()) as { keys?: (JsonWebKey & { kid?: string })[] };
  const jwk = keys?.find((k) => k.kid === header.kid && k.kty === 'RSA');
  if (!jwk) throw new Error('the ID token is signed with an unknown key');
  const valid = crypto.verify(
    'RSA-SHA256',
    Buffer.from(`${pieces[0]}.${pieces[1]}`),
    crypto.createPublicKey({ key: jwk, format: 'jwk' }),
    Buffer.from(pieces[2], 'base64url'),
  );
  if (!valid) throw new Error('the ID token has a bad signature');

  const c: Claims = part(pieces[1]);
  if (typeof c.iss !== 'string' || !ISSUERS.includes(c.iss)) throw new Error('the ID token has the wrong issuer');
  if (c.aud !== clientId) throw new Error('the ID token is for another app');
  if (c.azp !== undefined && c.azp !== clientId) throw new Error('the ID token is for another app');
  if (typeof c.exp !== 'number' || c.exp * 1000 <= now.getTime() - SKEW_MS) throw new Error('the ID token has expired');
  if (typeof c.iat !== 'number' || c.iat * 1000 > now.getTime() + SKEW_MS) throw new Error('the ID token is from the future');
  if (typeof c.nonce !== 'string' || !same(c.nonce, nonce)) throw new Error('the ID token is for another attempt');
  return c;
}

/**
 * The Stanford student these claims are about, or null. All three have to
 * hold: Google says the account belongs to stanford.edu (hd), Google has
 * verified the address, and the address is a Stanford one. A personal Google
 * account made with a Stanford address has no hd claim, so it's refused.
 */
export function stanfordIdentity(c: Claims): GoogleIdentity | null {
  if (c.hd !== HOSTED_DOMAIN || c.email_verified !== true || typeof c.email !== 'string') return null;
  const email = normalizeEmail(c.email);
  if (!isStanfordEmail(email) || localPartProblem(email)) return null;
  const name = typeof c.name === 'string' ? c.name.trim().replace(/\s+/g, ' ') : '';
  return { email, name: name || email.split('@')[0] };
}
