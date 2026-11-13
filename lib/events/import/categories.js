// Category rules for imported events. The one place that decides whether an
// event from events.stanford.edu, the GSB website or Stanford Live shows as
// academic, social, sports or career. Tests: tests/events/import-categories.test.js.
//
// Rules are checked in order; the first that matches wins:
//
//   1. sports    athletics: games, matches, races, fitness and recreational sport
//   2. social    performances: concerts, theater, dance, film screenings, receptions
//                (every Stanford Live event is a performance, so it's social)
//   3. career    recruiting, careers, jobs, entrepreneurship, startups, investing
//   4. academic  lectures, talks, seminars, conferences, classes, exams, deadlines
//   5. academic  anything unclear
//
// Sports and performances come first because they are the most specific
// ("Entrepreneurs' soccer match" is still a game). Career comes before
// academic, so "Entrepreneurship conference" is career.
//
// Each rule looks at the title and at the source's own labels (Localist event
// types, department names) when there are any. Words match whole words, so
// "ski" doesn't hit "skills" and "talk" doesn't hit "talkative". "Social" on
// its own isn't a social word: "Social innovation" talks are academic.

/** @typedef {import('../validation.js').Category} Category */

/**
 * @typedef {{
 *   title: string,
 *   source: 'stanford_events' | 'gsb_site' | 'stanford_live',
 *   types?: string[],
 *   departments?: string[],
 * }} CategoryInput
 */

/**
 * @typedef {{
 *   category: Category,
 *   why: string,
 *   sources?: CategoryInput['source'][],
 *   types?: string[],
 *   departments?: RegExp,
 *   words?: RegExp,
 * }} Rule
 */

/** @param {string[]} list */
const words = (list) => new RegExp(`\\b(?:${list.join('|')})\\b`, 'i');

/** @type {readonly Rule[]} */
export const RULES = Object.freeze([
  {
    category: 'sports',
    why: 'athletics',
    types: ['Fitness/Recreational Sport', 'Athletics'],
    departments: /athletics|recreation and wellness/i,
    words: words([
      'athletics?', 'basketball', 'football', 'soccer', 'baseball', 'softball', 'volleyball', 'tennis',
      'golf', 'rugby', 'lacrosse', 'hockey', 'water polo', 'swim(?:ming)?', 'track and field', 'cross country',
      'marathon', '5k', '10k', 'fun run', 'run club', 'ski(?:ing)?', 'surf(?:ing)?', 'climbing', 'cycling',
      'yoga', 'pickleball', 'squash', 'tournament', 'scrimmage', 'intramurals?',
      'vs\\.?', 'versus', 'game day', 'big game',
    ]),
  },
  {
    category: 'social',
    why: 'performance',
    sources: ['stanford_live'],
    types: ['Performance', 'Film/Screening', 'Social Event/Reception'],
    words: words([
      'concerts?', 'performances?', 'recital', 'symphony', 'orchestra', 'choir', 'chorale', 'jazz', 'opera',
      'ballet', 'dance', 'theater', 'theatre', 'musical', 'comedy', 'improv', 'film screening', 'screening',
      'movie night', 'live music', 'reception', 'mixer', 'happy hour', 'social hour', 'party', 'gala',
    ]),
  },
  {
    category: 'career',
    why: 'recruiting, career or entrepreneurship',
    departments: /entrepreneur|career/i,
    words: words([
      'recruiting', 'recruitment', 'careers?', 'jobs?', 'job search', 'internships?', 'hiring', 'employers?',
      'info(?:rmation)? sessions?', 'coffee chats?', 'networking', 'résumé', 'resume', 'interviews?',
      'entrepreneurs?', 'entrepreneurship', 'entrepreneurial', 'startups?', 'start-ups?', 'founders?',
      'co-founder', 'venture', 'vcs?', 'investors?', 'investing', 'fund managers?', 'family office', 'pitch',
      'demo day', 'accelerator',
    ]),
  },
  {
    category: 'academic',
    why: 'lecture, conference or deadline',
    types: ['Lecture/Presentation/Talk', 'Class/Seminar', 'Conference/Symposium', 'Workshop', 'Academic Dates', 'PhD Defense'],
    words: words([
      'lectures?', 'talks?', 'seminars?', 'colloquium', 'symposium', 'conferences?', 'forum', 'workshops?',
      'panel', 'keynote', 'fireside chat', 'conversation', 'book talk', 'research', 'classes', 'class',
      'courses?', 'exams?', 'finals', 'deadlines?', 'recess', 'registration', 'enrollment', 'defense',
    ]),
  },
]);

/**
 * The category for an imported event, and which rule decided it.
 * @param {CategoryInput} input
 * @returns {{ category: Category, why: string }}
 */
export function categorize({ title, source, types = [], departments = [] }) {
  for (const rule of RULES) {
    if (
      rule.sources?.includes(source) ||
      (rule.types && types.some((t) => rule.types?.includes(t))) ||
      (rule.departments && departments.some((d) => rule.departments?.test(d))) ||
      (rule.words && rule.words.test(title))
    ) {
      return { category: rule.category, why: rule.why };
    }
  }
  return { category: 'academic', why: 'unclear, so academic' };
}
