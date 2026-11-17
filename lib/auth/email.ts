// Stanford-only email addresses. Emails are stored encrypted, so the
// database can't check the domain. These rules are the only check.

export const ALLOWED_EMAIL_DOMAINS = ['stanford.edu', 'gsb.stanford.edu'] as const;

/** Trimmed and lowercased. */
export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

/** True for name@stanford.edu and name@gsb.stanford.edu (after normalizing). */
export function isStanfordEmail(email: string): boolean {
  const m = /^[^\s@]+@([^\s@]+)$/.exec(normalizeEmail(email));
  return !!m && (ALLOWED_EMAIL_DOMAINS as readonly string[]).includes(m[1]);
}

/**
 * What's wrong with the part before the @, or null if it's fine. A + tag
 * (name+1@stanford.edu) would let one inbox hold many accounts, so it's
 * refused. Anything other than letters, digits, dots, hyphens and
 * underscores is refused too, because the address ends up in mailto: links
 * where characters like ? and & could add hidden recipients.
 */
export function localPartProblem(email: string): 'plus' | 'characters' | null {
  const local = normalizeEmail(email).split('@')[0];
  if (local.includes('+')) return 'plus';
  if (!/^[a-z0-9._-]+$/.test(local)) return 'characters';
  return null;
}

/**
 * The form every new account's email is stored and hashed in (users.email_enc
 * and users.email_hash): trimmed, lowercased, and with @gsb.stanford.edu
 * written as @stanford.edu.
 *
 * A GSB student's @gsb.stanford.edu address and their @stanford.edu address
 * both use their SUNet ID before the @, so they reach the same person. Keying
 * the account on one form stops that person from holding two accounts, and
 * @stanford.edu is the one every student has. This relies on a name before
 * the @ meaning the same person in both domains. If two different people
 * ever had the same name there, the second to sign up would be told the
 * address is taken and would need an admin to sort it out.
 *
 * Accounts made before this existed were hashed from the address as typed,
 * which for a GSB student can be the @gsb.stanford.edu form. SQL can't
 * recompute those hashes, so lookups try every form (storedEmailForms).
 */
export function canonicalEmail(raw: string): string {
  return normalizeEmail(raw).replace(/@gsb\.stanford\.edu$/, '@stanford.edu');
}

/**
 * Every form an account's email may have been hashed from, canonical first:
 * name@stanford.edu, then name@gsb.stanford.edu. Sign-in and sign-up look up
 * both, so an older account hashed from either form is still found, and
 * nobody can sign up again with the other form. Other addresses have only one
 * form.
 */
export function storedEmailForms(raw: string): string[] {
  const canonical = canonicalEmail(raw);
  const gsb = canonical.replace(/@stanford\.edu$/, '@gsb.stanford.edu');
  return gsb === canonical ? [canonical] : [canonical, gsb];
}
