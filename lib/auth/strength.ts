// zxcvbn strength rating, ported from A10.

import zxcvbn from 'zxcvbn';

export const MIN_SCORE = 3; // out of 4

// zxcvbn slows down sharply on long passwords (about half a second at 200
// characters), so only the first 72 characters are rated. A password whose
// first 72 characters already rate 3 or better is at least that strong.
// [...s] counts characters, not UTF-16 code units.
export const RATED_CHARS = 72;

export type Strength = { score: number; warning: string; suggestions: string[] };

/**
 * userInputs are words specific to this student, such as their email and
 * name, that zxcvbn should treat as easy to guess.
 */
export function rateStrength(password: string, userInputs: string[] = []): Strength {
  const rated = [...password].slice(0, RATED_CHARS).join('');
  const { score, feedback } = zxcvbn(rated, userInputs.filter(Boolean));
  return { score, warning: feedback.warning, suggestions: feedback.suggestions };
}
