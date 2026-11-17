import { test } from 'node:test';
import assert from 'node:assert/strict';

import { joinProblem, postProblem, RIDE_LIMITS } from '../../lib/rideshare/limits.js';

test('posting: under both limits is fine; at either limit says why and what to do', () => {
  assert.equal(postProblem({ postedLast24h: RIDE_LIMITS.postsPerDay - 1, openOrganized: RIDE_LIMITS.openOrganizedMax - 1 }), null);
  assert.match(postProblem({ postedLast24h: RIDE_LIMITS.postsPerDay, openOrganized: 0 }), /Try again tomorrow\.$/);
  assert.match(postProblem({ postedLast24h: 0, openOrganized: RIDE_LIMITS.openOrganizedMax }), /Close one/);
});

test('joining: the daily limit', () => {
  assert.equal(joinProblem({ joinedLast24h: RIDE_LIMITS.joinsPerDay - 1 }), null);
  assert.match(joinProblem({ joinedLast24h: RIDE_LIMITS.joinsPerDay }), /joined 10 rides/);
});

test('messages follow the writing guide: full sentences, no exclamation marks', () => {
  for (const m of [postProblem({ postedLast24h: 99, openOrganized: 0 }), postProblem({ postedLast24h: 0, openOrganized: 99 }), joinProblem({ joinedLast24h: 99 })]) {
    assert.match(m, /\.$/);
    assert.doesNotMatch(m, /!/);
  }
});
