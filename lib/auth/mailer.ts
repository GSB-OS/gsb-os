// Sending sign-up email (issues #42 and #50). No email library: one POST to
// Resend's HTTP API with plain fetch, which tests replace with a fake.
//
// - RESEND_API_KEY and MAIL_FROM set: sends through Resend.
// - Not set, outside production: prints the link to the server console
//   ("Dev: verification link for ...") so sign-up works locally with no setup.
// - Not set, in production (including Vercel previews): refuses, and sign-up
//   shows a friendly error instead of creating accounts nobody can verify.
//
// Links are built from a base URL the deployment sets (APP_URL, or the URLs
// Vercel provides), never from the request's Host header, which the client
// controls.
//
// Copy follows design-system/voice-and-writing.md. The emails never include
// anything the person signing up typed except the address itself, so nobody
// can use sign-up to send their own words to a Stanford inbox.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

type Fetch = typeof globalThis.fetch;
export type MailEnv = Record<string, string | undefined>;

export type MailKind = 'verify' | 'already-registered';
export type Mail = { kind: MailKind; to: string; subject: string; text: string; link: string };

export const RESEND_URL = 'https://api.resend.com/emails';
const RESEND_TIMEOUT_MS = 10_000;

/** NODE_ENV=production covers `next start` and every Vercel deployment; VERCEL_ENV covers previews built differently. */
export function isProduction(env: MailEnv = process.env): boolean {
  return env.NODE_ENV === 'production' || env.VERCEL_ENV === 'production' || env.VERCEL_ENV === 'preview';
}

function cleanBase(raw: string, { allowHttp }: { allowHttp: boolean }): string | null {
  let url: URL;
  try {
    url = new URL(raw.includes('://') ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && !(allowHttp && url.protocol === 'http:')) return null;
  if (url.username || url.password || url.search || url.hash) return null;
  return url.origin + url.pathname.replace(/\/+$/, '');
}

/**
 * The site's own address for links in emails, or null if there isn't one we
 * can trust. In order: APP_URL, then on Vercel the production domain
 * (production) or this deployment's URL (previews), then, outside production
 * only, http://127.0.0.1:3000.
 */
export function appBaseUrl(env: MailEnv = process.env): string | null {
  const prod = isProduction(env);
  if (env.APP_URL) return cleanBase(env.APP_URL, { allowHttp: !prod });
  if (env.VERCEL_ENV === 'production' && env.VERCEL_PROJECT_PRODUCTION_URL) {
    return cleanBase(env.VERCEL_PROJECT_PRODUCTION_URL, { allowHttp: false });
  }
  if (env.VERCEL_URL) return cleanBase(env.VERCEL_URL, { allowHttp: false });
  return prod ? null : 'http://127.0.0.1:3000';
}

const resendConfigured = (env: MailEnv) => !!env.RESEND_API_KEY && !!env.MAIL_FROM;

/**
 * Why email can't be sent from here, or null if it can. Sign-up checks this
 * before creating anything. The reason is for the server log, not the page.
 */
export function mailProblem(env: MailEnv = process.env): string | null {
  if (!appBaseUrl(env)) return 'APP_URL is missing or invalid, and no Vercel URL is set.';
  if (!resendConfigured(env) && isProduction(env)) return 'RESEND_API_KEY and MAIL_FROM are not set.';
  return null;
}

// ---- The two emails ----

export const VERIFY_SUBJECT = 'Finish signing up for GSB OS';
export const ALREADY_SUBJECT = 'You already have a GSB OS account';

export function verificationMail(to: string, link: string, minutes: number): Mail {
  return {
    kind: 'verify',
    to,
    subject: VERIFY_SUBJECT,
    link,
    text: [
      'Open this link to finish signing up for GSB OS. You\'ll enter the password you chose, and then you\'re signed in.',
      '',
      link,
      '',
      `The link works once and expires in ${minutes} minutes. If it expires, the page it opens lets you send a new one.`,
      '',
      "If you didn't sign up for GSB OS, you can ignore this email. Nobody can use an account with this address without the link.",
    ].join('\n'),
  };
}

export function alreadyRegisteredMail(to: string, signInLink: string): Mail {
  return {
    kind: 'already-registered',
    to,
    subject: ALREADY_SUBJECT,
    link: signInLink,
    text: [
      'Someone just tried to sign up for GSB OS with this email. You already have an account, so nothing changed.',
      '',
      'Sign in with your Stanford email and your GSB OS password:',
      signInLink,
      '',
      "If that wasn't you, you can ignore this email. Your account and password are unchanged.",
    ].join('\n'),
  };
}

// ---- Sending ----

const DEV_LABEL: Record<MailKind, string> = { verify: 'verification link', 'already-registered': 'sign-in link' };

/**
 * Sends one email. Throws if Resend refuses it or can't be reached, or if
 * email isn't set up in production.
 *
 * MAIL_DEV_OUTBOX (end-to-end tests only) also saves each email as a JSON
 * file in that folder, so a test can open the link. It is ignored in
 * production and on Vercel, so it can't expose links there.
 */
export async function sendMail(
  mail: Mail,
  { fetch = globalThis.fetch, env = process.env }: { fetch?: Fetch; env?: MailEnv } = {},
): Promise<void> {
  if (resendConfigured(env)) {
    const res = await fetch(RESEND_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: env.MAIL_FROM, to: [mail.to], subject: mail.subject, text: mail.text }),
      signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
      cache: 'no-store',
    });
    // Status only: the response body could echo the address.
    if (!res.ok) throw new Error(`Resend answered ${res.status}`);
    return;
  }
  if (isProduction(env)) throw new Error('Email is not set up: RESEND_API_KEY and MAIL_FROM are missing.');
  console.log(`Dev: ${DEV_LABEL[mail.kind]} for ${mail.to}: ${mail.link}`);
  if (env.MAIL_DEV_OUTBOX && !env.VERCEL) writeDevOutbox(env.MAIL_DEV_OUTBOX, mail);
}

function writeDevOutbox(dir: string, mail: Mail) {
  const folder = path.resolve(dir);
  fs.mkdirSync(folder, { recursive: true });
  const file = path.join(folder, `${Date.now()}-${crypto.randomBytes(4).toString('hex')}.json`);
  fs.writeFileSync(file, JSON.stringify(mail));
}
