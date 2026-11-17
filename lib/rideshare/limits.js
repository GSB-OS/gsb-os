// Per-student limits for Rideshare, so a bug, a script or one very keen
// student can't fill the database, flood the browse feed, or join and leave
// every airport ride to see who's away (security audit SA-20). Pure
// functions; store.ts counts from the database and asks these. Explained in
// docs/modules/rideshare.md ("Cost controls").

export const RIDE_LIMITS = Object.freeze({
  /** Rides one student can post in any rolling 24 hours. */
  postsPerDay: 5,
  /** Upcoming open rides one student can be organizing at once. */
  openOrganizedMax: 8,
  /** Rides one student can join in any rolling 24 hours, counted even if they leave again. */
  joinsPerDay: 10,
  /** The browse feed shows at most this many rides, and only this far ahead. */
  browseMax: 100,
  browseDaysAhead: 60,
  /** My rides shows at most this many past rides. */
  pastMax: 20,
});

/**
 * Why this student can't post another ride right now, or null if they can.
 * @param {{ postedLast24h: number, openOrganized: number }} counts
 * @returns {string | null}
 */
export function postProblem({ postedLast24h, openOrganized }) {
  if (postedLast24h >= RIDE_LIMITS.postsPerDay) {
    return `You've posted ${RIDE_LIMITS.postsPerDay} rides in the last 24 hours, the most we allow. Try again tomorrow.`;
  }
  if (openOrganized >= RIDE_LIMITS.openOrganizedMax) {
    return `You're organizing ${RIDE_LIMITS.openOrganizedMax} open rides. Close one you don't need before posting another.`;
  }
  return null;
}

/**
 * Why this student can't join another ride right now, or null if they can.
 * @param {{ joinedLast24h: number }} counts
 * @returns {string | null}
 */
export function joinProblem({ joinedLast24h }) {
  if (joinedLast24h >= RIDE_LIMITS.joinsPerDay) {
    return `You've joined ${RIDE_LIMITS.joinsPerDay} rides in the last 24 hours, the most we allow. Try again tomorrow.`;
  }
  return null;
}
