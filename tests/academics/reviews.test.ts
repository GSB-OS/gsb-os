// Course reviews and bidding tips: the form checks and the database rules from
// docs/modules/academics.md ("Server rules"), on an in-process PGlite database
// with every migration applied. Never touches .data/ or a DATABASE_URL.
import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';

import { wrapPglite, type Db } from '../../lib/db/db.ts';
import { migrate } from '../../lib/db/migrate.ts';
import { seedUsersAndGroups, seedUserIds } from '../../lib/db/seed.ts';
import {
  REVIEW_LIMITS, TIP_LIMITS, cleanBody, formatPosted, ratingLabel, termOptions, textProblem, validateReview, validateTip,
} from '../../lib/academics/validation.ts';
import {
  TIPS_SHOWN, addTip, courseRef, deleteReview, deleteTip, listProfessorReviews, listReviews, listTips, ratingsBySlug, saveReview,
} from '../../lib/academics/reviews.ts';

const NOV_17 = new Date('2026-11-17T18:00:00Z');
const GOOD = 'Heavy reading in the first half, but the cases were worth it.';

describe('validateReview', () => {
  const opts = { professorIds: [7, 9], now: NOV_17 };
  const input = (o: Partial<Record<'rating' | 'body' | 'termTaken' | 'professorId', unknown>> = {}) => ({
    rating: '4', body: GOOD, termTaken: '', professorId: '', ...o,
  });

  test('accepts a rating and text, with the optional fields empty', () => {
    assert.deepEqual(validateReview(input(), opts), {
      ok: true,
      value: { rating: 4, body: GOOD, termTaken: null, professorId: null },
    });
  });

  test('accepts a professor who teaches the course and a listed term', () => {
    const r = validateReview(input({ professorId: '9', termTaken: 'Spring 2026' }), opts);
    assert.ok(r.ok);
    assert.equal(r.value.professorId, 9);
    assert.equal(r.value.termTaken, 'Spring 2026');
  });

  test('the rating is a whole number from 1 to 5', () => {
    for (const rating of ['', '0', '6', '3.5', 'five', undefined, 4]) {
      const r = validateReview(input({ rating }), opts);
      assert.equal(r.ok, false, String(rating));
      if (!r.ok) assert.equal(r.errors.rating, 'Pick a rating from 1 to 5 stars.');
    }
  });

  test(`the review is ${REVIEW_LIMITS.bodyMin} to ${REVIEW_LIMITS.bodyMax} characters after trimming`, () => {
    const short = validateReview(input({ body: '   Too short.       ' }), opts);
    assert.ok(!short.ok && short.errors.body === 'Write at least 20 characters.');
    const long = validateReview(input({ body: 'a'.repeat(2001) }), opts);
    assert.ok(!long.ok && long.errors.body === 'Use 2,000 characters or fewer. You have 2,001.');
    assert.ok(validateReview(input({ body: 'a'.repeat(2000) }), opts).ok);
    const empty = validateReview(input({ body: '   ' }), opts);
    assert.ok(!empty.ok && empty.errors.body === 'Write a few words first.');
  });

  test("a professor who doesn't teach the course, or a term off the list, is refused", () => {
    const prof = validateReview(input({ professorId: '8' }), opts);
    assert.ok(!prof.ok && prof.errors.professorId === 'Pick a professor from the list.');
    const junk = validateReview(input({ professorId: '9; drop table' }), opts);
    assert.ok(!junk.ok && junk.errors.professorId);
    const term = validateReview(input({ termTaken: 'Autumn 2019' }), opts);
    assert.ok(!term.ok && term.errors.termTaken === 'Pick a term from the list.');
  });

  test('reports every problem at once', () => {
    const r = validateReview({ rating: '', body: 'short', termTaken: 'x', professorId: '1' }, opts);
    assert.ok(!r.ok);
    assert.deepEqual(Object.keys(r.errors).sort(), ['body', 'professorId', 'rating', 'termTaken']);
  });
});

describe('textProblem: what students may not post', () => {
  test('phone numbers, email addresses and payment handles', () => {
    assert.match(textProblem('Text me at (650) 555-0123 about it') ?? '', /phone number/);
    assert.match(textProblem('Email sam@stanford.edu for my notes') ?? '', /email address/);
    assert.match(textProblem('I sell my notes, Venmo me') ?? '', /payment/);
  });

  test("a student's own results", () => {
    for (const t of ['It tanked my GPA', 'My grade was fine', 'I got an A- with little work', 'got a B+ in the end']) {
      assert.equal(textProblem(t), 'Keep it about the course, not your own results.', t);
    }
  });

  test('course-level talk is fine', () => {
    for (const t of [
      'Graded on a curve, with a big final.',
      'I got a lot out of the cases.',
      'Got a bad feeling at first, then loved it.',
      'Take it in 2026-27 if you can.',
      'Session 12 is the best one.',
    ]) {
      assert.equal(textProblem(t), null, t);
    }
  });

  test('tips may not give bid points', () => {
    for (const t of ['Bid 1,500 points to be safe', 'It went for 900 pts last year', 'bidding 400 got me in']) {
      assert.match(textProblem(t, { tip: true }) ?? '', /bid points or results/, t);
    }
    assert.equal(textProblem('Clears in round 1, bid early.', { tip: true }), null);
    assert.equal(textProblem('Fills in round 2 for MBA2s.', { tip: true }), null);
  });
});

describe('validateTip', () => {
  test(`a tip is ${TIP_LIMITS.bodyMin} to ${TIP_LIMITS.bodyMax} characters of general advice`, () => {
    assert.deepEqual(validateTip({ body: '  Clears in round 1.  ' }), { ok: true, value: { body: 'Clears in round 1.' } });
    const short = validateTip({ body: 'Easy.' });
    assert.ok(!short.ok && short.errors.body === 'Write at least 10 characters.');
    const long = validateTip({ body: 'x'.repeat(501) });
    assert.ok(!long.ok && long.errors.body === 'Use 500 characters or fewer. You have 501.');
    assert.equal(validateTip({ body: 'Bid 2000 points' }).ok, false);
  });
});

describe('formatting', () => {
  test('cleanBody trims and keeps paragraphs', () => {
    assert.equal(cleanBody('  One.\r\n\r\n\r\n\r\nTwo.  '), 'One.\n\nTwo.');
    assert.equal(cleanBody(42), '');
  });

  test('termOptions lists the current quarter and the 11 before it', () => {
    const terms = termOptions(NOV_17);
    assert.equal(terms.length, 12);
    assert.deepEqual(terms.slice(0, 5), ['Autumn 2026', 'Summer 2026', 'Spring 2026', 'Winter 2026', 'Autumn 2025']);
    assert.equal(terms.at(-1), 'Winter 2024');
    assert.equal(termOptions(new Date('2027-02-10T18:00:00Z'))[0], 'Winter 2027');
    assert.equal(termOptions(new Date('2027-04-10T18:00:00Z'))[0], 'Spring 2027');
    assert.equal(termOptions(new Date('2027-07-10T18:00:00Z'))[0], 'Summer 2027');
  });

  test('formatPosted follows the writing guide', () => {
    const ago = (ms: number) => formatPosted(new Date(NOV_17.getTime() - ms), NOV_17);
    assert.equal(ago(10_000), 'just now');
    assert.equal(ago(5 * 60_000), '5 min ago');
    assert.equal(ago(2 * 3600_000), '2 h ago');
    assert.equal(ago(30 * 3600_000), 'yesterday');
    assert.equal(ago(3 * 86400_000), '3 days ago');
    assert.equal(ago(20 * 86400_000), 'Wed, Oct 28');
    assert.equal(formatPosted(new Date('2025-11-12T20:00:00Z'), NOV_17), 'Nov 12, 2025');
  });

  test('ratingLabel', () => {
    assert.equal(ratingLabel(4.333, 27), '4.3 (27 reviews)');
    assert.equal(ratingLabel(5, 1), '5.0 (1 review)');
    assert.equal(ratingLabel(null, 0), 'No ratings yet');
  });
});

describe('reviews and tips in the database', () => {
  let db: Db;
  let users: Awaited<ReturnType<typeof seedUserIds>>;
  const course: Record<string, number> = {};
  let profA: number;
  let profB: number;
  const admin = () => ({ id: users.admin, role: 'admin' as const });
  const student = (key: 'student' | 's2' | 's3' | 'leader') => ({
    id: users[key],
    role: key === 'leader' ? ('group_leader' as const) : ('student' as const),
  });
  const fields = (rating: number, body = GOOD) => ({ rating, body, termTaken: null, professorId: null });

  before(async () => {
    db = wrapPglite(new PGlite());
    await migrate(db);
    await seedUsersAndGroups(db);
    users = await seedUserIds(db);
    const add = async (code: string, opts: { listed?: boolean; active?: boolean } = {}) => {
      const slug = code.toLowerCase().replace(' ', '-');
      const [{ id }] = await db.query<{ id: number }>(
        `insert into academics_courses (code, slug, subject, title, in_catalog, active)
         values ($1, $2, $3, $4, $5, $6) returning id`,
        [code, slug, code.split(' ')[0], `${code} title`, opts.listed ?? true, opts.active ?? true],
      );
      course[slug] = id;
    };
    for (const c of ['STRAMGT 209', 'OB 374', 'FINANCE 220', 'MKTG 355']) await add(c);
    await add('GSBGEN 999', { listed: false });
    await add('ACCT 999', { active: false });
    [{ id: profA }, { id: profB }] = await db.query<{ id: number }>(
      "insert into academics_professors (slug, name) values ('ana-alvarez', 'Ana Alvarez'), ('ben-brooks', 'Ben Brooks') returning id",
    );
    await db.query(
      `insert into academics_course_professors (course_id, professor_id, term)
       values ($1, $2, '2025-2026 Autumn'), ($1, $2, '2026-2027 Autumn'), ($1, $3, '2026-2027 Winter')`,
      [course['stramgt-209'], profA, profB],
    );
  });
  after(async () => { await db?.close(); });
  beforeEach(async () => {
    await db.query('delete from academics_course_reviews');
    await db.query('delete from academics_bidding_tips');
  });

  test('courseRef finds listed, active courses with their professors once each', async () => {
    const ref = await courseRef(db, 'stramgt-209');
    assert.equal(ref?.code, 'STRAMGT 209');
    assert.deepEqual(ref?.professors, [{ id: profA, name: 'Ana Alvarez' }, { id: profB, name: 'Ben Brooks' }]);
    assert.equal(await courseRef(db, 'gsbgen-999'), null);
    assert.equal(await courseRef(db, 'acct-999'), null);
    assert.equal(await courseRef(db, 'nope'), null);
  });

  test("a professor's page lists only reviews tied to them, without authors, and the courses to review", async () => {
    await saveReview(db, { courseId: course['stramgt-209'], userId: users.student, fields: { ...fields(5), professorId: profA } });
    await saveReview(db, { courseId: course['stramgt-209'], userId: users.s2, fields: { ...fields(3), professorId: profB } });
    await saveReview(db, { courseId: course['stramgt-209'], userId: users.s3, fields: fields(1) });
    const page = await listProfessorReviews(db, 'ana-alvarez', users.student);
    assert.ok(page);
    assert.equal(page.summary.count, 1);
    assert.equal(page.summary.average, 5);
    assert.equal(page.reviews[0].courseCode, 'STRAMGT 209');
    assert.equal(page.reviews[0].mine, true);
    assert.equal('userId' in page.reviews[0], false);
    assert.deepEqual(page.courses, [{ slug: 'stramgt-209', code: 'STRAMGT 209', title: 'STRAMGT 209 title' }]);
    const other = await listProfessorReviews(db, 'ben-brooks', users.student);
    assert.equal(other?.reviews[0].mine, false);
    assert.equal(await listProfessorReviews(db, 'nobody', users.student), null);
  });

  test('one review per student per course: saving again updates it', async () => {
    const first = await saveReview(db, { courseId: course['stramgt-209'], userId: users.student, fields: fields(3) });
    assert.equal(first.created, true);
    const again = await saveReview(db, {
      courseId: course['stramgt-209'],
      userId: users.student,
      fields: { rating: 5, body: 'Changed my mind, it was the best course I took.', termTaken: 'Autumn 2025', professorId: profA },
    });
    assert.deepEqual(again, { id: first.id, created: false });
    const { reviews, summary } = await listReviews(db, course['stramgt-209'], users.student);
    assert.equal(reviews.length, 1);
    assert.equal(reviews[0].rating, 5);
    assert.equal(reviews[0].professorName, 'Ana Alvarez');
    assert.equal(reviews[0].termTaken, 'Autumn 2025');
    assert.ok(reviews[0].updatedAt >= reviews[0].createdAt);
    assert.deepEqual(summary, { average: 5, count: 1, counts: [0, 0, 0, 0, 1] });
  });

  test('the average and counts are computed from every review, and only the viewer sees "mine"', async () => {
    await saveReview(db, { courseId: course['stramgt-209'], userId: users.student, fields: fields(4) });
    await saveReview(db, { courseId: course['stramgt-209'], userId: users.s2, fields: fields(5) });
    await saveReview(db, { courseId: course['stramgt-209'], userId: users.s3, fields: fields(1) });
    await saveReview(db, { courseId: course['ob-374'], userId: users.s3, fields: fields(2) });

    const asStudent = await listReviews(db, course['stramgt-209'], users.student);
    assert.equal(asStudent.summary.count, 3);
    assert.ok(Math.abs((asStudent.summary.average ?? 0) - 10 / 3) < 1e-9);
    assert.deepEqual(asStudent.summary.counts, [1, 0, 0, 1, 1]);
    assert.deepEqual(asStudent.reviews.filter((r) => r.mine).map((r) => r.rating), [4]);
    const asAdmin = await listReviews(db, course['stramgt-209'], users.admin);
    assert.equal(asAdmin.reviews.filter((r) => r.mine).length, 0);

    const ratings = await ratingsBySlug(db);
    assert.deepEqual(ratings['ob-374'], { average: 2, count: 1 });
    assert.equal(ratings['stramgt-209'].count, 3);
    assert.equal(ratings['finance-220'], undefined);
  });

  test("reviews and tips never carry the author's id, name or email", async () => {
    await saveReview(db, { courseId: course['stramgt-209'], userId: users.s2, fields: fields(4) });
    await addTip(db, { courseId: course['stramgt-209'], userId: users.s2, body: 'Clears in round 1.' });
    const { reviews } = await listReviews(db, course['stramgt-209'], users.student);
    const { tips } = await listTips(db, course['stramgt-209'], users.student);
    for (const item of [...reviews, ...tips]) {
      assert.deepEqual(Object.keys(item).filter((k) => /user|author|email|name$/i.test(k) && k !== 'professorName'), []);
    }
    const out = JSON.stringify([reviews, tips]);
    assert.ok(!out.includes('Casey') && !out.includes('test.student2'));
  });

  test('authors delete their own review, admins remove anyone’s, others are refused', async () => {
    const mine = await saveReview(db, { courseId: course['stramgt-209'], userId: users.student, fields: fields(4) });
    const theirs = await saveReview(db, { courseId: course['stramgt-209'], userId: users.s2, fields: fields(2) });
    assert.equal(await deleteReview(db, theirs.id, student('student')), 'not-allowed');
    assert.equal(await deleteReview(db, theirs.id, student('leader')), 'not-allowed');
    assert.equal(await deleteReview(db, mine.id, student('student')), 'deleted');
    assert.equal(await deleteReview(db, theirs.id, admin()), 'removed');
    assert.equal(await deleteReview(db, theirs.id, admin()), 'not-found');
    assert.equal((await listReviews(db, course['stramgt-209'], users.student)).summary.count, 0);
  });

  test('the table still refuses bad ratings and lengths if the checks are skipped', async () => {
    await assert.rejects(saveReview(db, { courseId: course['stramgt-209'], userId: users.student, fields: fields(6) }));
    await assert.rejects(
      saveReview(db, { courseId: course['stramgt-209'], userId: users.student, fields: fields(3, 'short') }),
    );
  });

  test('tips list newest first, mark the viewer’s own, and delete like reviews', async () => {
    const t0 = new Date('2026-11-10T18:00:00Z');
    const a = await addTip(db, { courseId: course['stramgt-209'], userId: users.student, body: 'Clears in round 1.', now: t0 });
    const b = await addTip(db, {
      courseId: course['stramgt-209'],
      userId: users.s2,
      body: 'MBA2s get in, MBA1s rarely.',
      now: new Date(t0.getTime() + 60_000),
    });
    assert.ok(a.ok && b.ok);
    const { tips, total } = await listTips(db, course['stramgt-209'], users.student);
    assert.equal(total, 2);
    assert.deepEqual(tips.map((t) => [t.body, t.mine]), [['MBA2s get in, MBA1s rarely.', false], ['Clears in round 1.', true]]);
    assert.equal(await deleteTip(db, b.id, student('student')), 'not-allowed');
    assert.equal(await deleteTip(db, a.id, student('student')), 'deleted');
    assert.equal(await deleteTip(db, b.id, admin()), 'removed');
    assert.equal((await listTips(db, course['stramgt-209'], users.student)).total, 0);
  });

  test(`a student can leave ${TIP_LIMITS.perCourse} tips per course and ${TIP_LIMITS.perDay} per day`, async () => {
    const now = new Date('2026-11-17T18:00:00Z');
    const add = (slug: string, at = now) => addTip(db, { courseId: course[slug], userId: users.student, body: 'Clears in round 1.', now: at });
    for (let i = 0; i < TIP_LIMITS.perCourse; i++) assert.ok((await add('stramgt-209')).ok);
    assert.deepEqual(await add('stramgt-209'), { ok: false, reason: 'per-course' });
    // Someone else isn't affected.
    assert.ok((await addTip(db, { courseId: course['stramgt-209'], userId: users.s2, body: 'Clears in round 2.', now })).ok);

    for (let i = 0; i < 3; i++) assert.ok((await add('ob-374')).ok);
    for (let i = 0; i < 3; i++) assert.ok((await add('finance-220')).ok);
    assert.ok((await add('mktg-355')).ok); // the 10th today
    assert.deepEqual(await add('mktg-355'), { ok: false, reason: 'per-day' });
    // A day later the daily count starts again (the per-course cap still holds).
    assert.ok((await add('mktg-355', new Date(now.getTime() + 25 * 3600_000))).ok);
  });

  test(`the course page lists the newest ${TIPS_SHOWN} tips and the total`, async () => {
    const t0 = new Date('2026-01-01T00:00:00Z').getTime();
    for (let i = 0; i < TIPS_SHOWN + 5; i++) {
      await db.query(
        'insert into academics_bidding_tips (course_id, user_id, body, created_at) values ($1, $2, $3, $4)',
        [course['stramgt-209'], users.s3, `Tip number ${i}.`, new Date(t0 + i * 60_000)],
      );
    }
    const { tips, total } = await listTips(db, course['stramgt-209'], users.student);
    assert.equal(total, TIPS_SHOWN + 5);
    assert.equal(tips.length, TIPS_SHOWN);
    assert.equal(tips[0].body, `Tip number ${TIPS_SHOWN + 4}.`);
  });
});
