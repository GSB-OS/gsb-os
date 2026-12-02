// The grading and assignment helpers in components/academics/visuals.tsx.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadVisuals } from './load-visuals.ts';

test('gradingKind sorts syllabus grading components into exams, participation, group and individual work', async () => {
  const { gradingKind } = (await loadVisuals()) as unknown as { gradingKind: (s: string) => string };
  assert.equal(gradingKind('Midterm exam, take-home part'), 'exam');
  assert.equal(gradingKind('Final exam'), 'exam');
  assert.equal(gradingKind('Class participation'), 'participation');
  assert.equal(gradingKind('Class engagement (attendance, participation, case write-ups)'), 'participation');
  assert.equal(gradingKind('Southwest Airlines group exercise'), 'group');
  assert.equal(gradingKind('Final paper (team of two or individual)'), 'group');
  assert.equal(gradingKind('Final valuation project'), 'individual');
});

test('splitDetail takes the bracketed detail off an assignment name', async () => {
  const { splitDetail } = (await loadVisuals()) as unknown as { splitDetail: (s: string) => unknown };
  assert.deepEqual(splitDetail('Final group project (prospectus, 10-page memo to a CEO, 5-minute pitch)'),
    { name: 'Final group project', detail: 'prospectus, 10-page memo to a CEO, 5-minute pitch' });
  assert.deepEqual(splitDetail('Great Debates on antitrust in live music'), { name: 'Great Debates on antitrust in live music', detail: null });
});
