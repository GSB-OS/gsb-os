// Stanford-only email addresses. The users table enforces the same rule with
// a check constraint.

export const ALLOWED_EMAIL_DOMAINS = ['stanford.edu', 'gsb.stanford.edu'] as const;

/** Trimmed and lowercased, the form every email is stored and looked up in. */
export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

/** True for name@stanford.edu and name@gsb.stanford.edu (after normalizing). */
export function isStanfordEmail(email: string): boolean {
  const m = /^[^\s@]+@([^\s@]+)$/.exec(normalizeEmail(email));
  return !!m && (ALLOWED_EMAIL_DOMAINS as readonly string[]).includes(m[1]);
}
