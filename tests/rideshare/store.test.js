// The Rideshare data layer (lib/rideshare/store.ts) against a real Postgres in
// memory: posting, the browse feed, join/leave/close, who sees emails and
// flights (SA-20), limits, encryption at rest and account deletion.
import { test, describe, afterEach } from 'node:test';
import assert from 'node:assert/strict';

import { setup, post, form, NOW, HOUR, closeAll } from './helpers.js';

afterEach(closeAll);
import {
  closeRide, createRide, deleteRideshareDataForUser, findSimilarRides, getMyRides, getRideDetail, joinRide,
  leaveRide, listUpcomingRides, parseRideId, reencryptAll, saveFlight,
} from '../../lib/rideshare/store.ts';
import { RIDE_LIMITS } from '../../lib/rideshare/limits.js';
import { setMasterKeysForTests } from '../../lib/rideshare/crypto.ts';
import { TEST_KEY, encryptRs1 } from './helpers.js';
import crypto from 'node:crypto';

const at = { now: NOW };
const later = (h) => ({ now: new Date(NOW.getTime() + h * HOUR) });

describe('posting a ride', () => {
  test('the organizer is the first member, and it shows in the feed for everyone', async () => {
    const ctx = await setup();
    const id = await post(ctx, 'student');
    const feed = await listUpcomingRides(ctx.db, ctx.as('s2'), { now: NOW, to: null });
    assert.equal(feed.length, 1);
    assert.equal(feed[0].id, id);
    assert.equal(feed[0].memberCount, 1);
    assert.equal(feed[0].destination, 'SFO');
    assert.equal(feed[0].organizerName, 'Sam R.');
    assert.equal(feed[0].estTotalFareCents, 8000);
    assert.equal(feed[0].mine, null);
    const mine = await listUpcomingRides(ctx.db, ctx.as('student'), { now: NOW, to: null });
    assert.equal(mine[0].mine, 'organizer');
  });

  test('field errors come back and nothing is saved', async () => {
    const ctx = await setup();
    const r = await createRide(ctx.db, ctx.as('student'), form({ destination: '', notes: 'text me 650-555-1234' }), at);
    assert.equal(r.ok, false);
    assert.ok(r.errors.destination);
    assert.match(r.errors.notes, /phone number/);
    assert.equal((await ctx.db.query('select count(*)::int as n from trips'))[0].n, 0);
  });

  test('signed out is refused', async () => {
    const ctx = await setup();
    assert.deepEqual(await createRide(ctx.db, null, form(), at), { ok: false, refusal: 'not_signed_in' });
  });

  test('"Join one instead?": a similar open ride is offered first, and Post anyway saves', async () => {
    const ctx = await setup();
    const existing = await post(ctx, 's2', { departAt: '2026-11-11T07:30' });
    const first = await createRide(ctx.db, ctx.as('student'), form(), at);
    assert.equal(first.ok, false);
    assert.deepEqual(first.similar.map((c) => c.id), [existing]);
    assert.equal((await ctx.db.query('select count(*)::int as n from trips'))[0].n, 1);
    const second = await createRide(ctx.db, ctx.as('student'), form(), { now: NOW, postAnyway: true });
    assert.equal(second.ok, true);
  });

  test('similar rides skip full, closed, far-off and your own rides, and other destinations', async () => {
    const ctx = await setup();
    const full = await post(ctx, 's2', { maxPeople: '2' });
    await joinRide(ctx.db, ctx.as('s3'), full, at);
    const closed = await post(ctx, 's4');
    await closeRide(ctx.db, ctx.as('s4'), closed, at);
    await post(ctx, 's5', { departAt: '2026-11-11T13:00' });
    await post(ctx, 'student');
    await post(ctx, 'leader', { destination: 'SJC', airport: 'SJC' });
    const good = await post(ctx, 'admin', { destination: 'SFO airport', departAt: '2026-11-11T06:15' });
    const similar = await findSimilarRides(ctx.db, ctx.as('student'), { destination: 'SFO', airport: 'SFO', departAt: new Date('2026-11-11T15:00:00Z') }, at);
    assert.deepEqual(similar.map((c) => c.id), [good]);
  });

  test('"other" places match on the place itself', async () => {
    const ctx = await setup();
    const napa = await post(ctx, 's2', { destination: 'Napa', airport: '', direction: '' });
    await post(ctx, 's3', { destination: 'Santa Cruz', airport: '', direction: '' });
    const similar = await findSimilarRides(ctx.db, ctx.as('student'), { destination: ' napa ', airport: null, departAt: new Date('2026-11-11T15:00:00Z') }, at);
    assert.deepEqual(similar.map((c) => c.id), [napa]);
  });

  test('limit: rides posted per day', async () => {
    const ctx = await setup();
    for (let i = 0; i < RIDE_LIMITS.postsPerDay; i++) await post(ctx, 'student', { departAt: `2026-11-1${i}T09:00` });
    const r = await createRide(ctx.db, ctx.as('student'), form({ departAt: '2026-11-20T09:00' }), { now: NOW, postAnyway: true });
    assert.equal(r.ok, false);
    assert.match(r.limit, /posted 5 rides in the last 24 hours/);
    // A day later the count has rolled over.
    const nextDay = await createRide(ctx.db, ctx.as('student'), form({ departAt: '2026-11-20T09:00' }), { now: new Date(NOW.getTime() + 25 * HOUR), postAnyway: true });
    assert.equal(nextDay.ok, true);
  });
});

describe('browse', () => {
  test('soonest first; past rides hidden; closed rides stay; destination filter', async () => {
    const ctx = await setup();
    const sfo = await post(ctx, 'student', { departAt: '2026-11-12T07:00' });
    const tahoe = await post(ctx, 's2', { destination: 'Tahoe', airport: '', direction: '', departAt: '2026-11-11T07:00' });
    const fromSfo = await post(ctx, 's3', { destination: 'GSB campus', originArea: 'SFO', direction: 'from_airport', departAt: '2026-11-13T22:00' });
    const gone = await post(ctx, 's4', { departAt: '2026-11-09T13:00' }); // 1 pm today, before "2 hours later"
    await closeRide(ctx.db, ctx.as('s2'), tahoe, at);
    const later2h = { now: new Date(NOW.getTime() + 2 * HOUR), to: null };
    const all = await listUpcomingRides(ctx.db, ctx.as('s5'), later2h);
    assert.deepEqual(all.map((c) => c.id), [tahoe, sfo, fromSfo]);
    assert.ok(!all.some((c) => c.id === gone));
    assert.equal(all[0].status, 'closed');
    const onlySfo = await listUpcomingRides(ctx.db, ctx.as('s5'), { ...later2h, to: 'sfo' });
    assert.deepEqual(onlySfo.map((c) => c.id), [sfo, fromSfo], 'SFO shows rides to and from SFO');
    assert.deepEqual((await listUpcomingRides(ctx.db, ctx.as('s5'), { ...later2h, to: 'tahoe' })).map((c) => c.id), [tahoe]);
    assert.deepEqual(await listUpcomingRides(ctx.db, ctx.as('s5'), { ...later2h, to: 'oak' }), []);
  });

  test('signed out sees nothing', async () => {
    const ctx = await setup();
    await post(ctx, 'student');
    assert.deepEqual(await listUpcomingRides(ctx.db, null, { now: NOW, to: null }), []);
    assert.equal(await getRideDetail(ctx.db, null, 1, at), null);
  });
});

describe('join, leave, close', () => {
  test('first click wins until full, then "full"; joining twice is refused', async () => {
    const ctx = await setup();
    const id = await post(ctx, 'student', { maxPeople: '3' });
    assert.deepEqual(await joinRide(ctx.db, ctx.as('s2'), id, at), { ok: true });
    assert.deepEqual(await joinRide(ctx.db, ctx.as('s2'), id, at), { ok: false, reason: 'already_member' });
    assert.deepEqual(await joinRide(ctx.db, ctx.as('s3'), id, at), { ok: true });
    assert.deepEqual(await joinRide(ctx.db, ctx.as('s4'), id, at), { ok: false, reason: 'full' });
    assert.equal((await getRideDetail(ctx.db, ctx.as('s4'), id, at)).memberCount, 3);
  });

  test('refused: missing, closed, departed, signed out', async () => {
    const ctx = await setup();
    const id = await post(ctx, 'student');
    assert.deepEqual(await joinRide(ctx.db, null, id, at), { ok: false, reason: 'not_signed_in' });
    assert.deepEqual(await joinRide(ctx.db, ctx.as('s2'), 999999, at), { ok: false, reason: 'not_found' });
    assert.deepEqual(await joinRide(ctx.db, ctx.as('s2'), id, later(48)), { ok: false, reason: 'departed' });
    await closeRide(ctx.db, ctx.as('student'), id, at);
    assert.deepEqual(await joinRide(ctx.db, ctx.as('s2'), id, at), { ok: false, reason: 'closed' });
  });

  test('a rider can leave; the organizer can\'t; leaving frees the seat', async () => {
    const ctx = await setup();
    const id = await post(ctx, 'student', { maxPeople: '2' });
    await joinRide(ctx.db, ctx.as('s2'), id, at);
    assert.deepEqual(await leaveRide(ctx.db, ctx.as('student'), id, at), { ok: false, reason: 'organizer_leave' });
    assert.deepEqual(await leaveRide(ctx.db, ctx.as('s3'), id, at), { ok: false, reason: 'not_member' });
    assert.deepEqual(await leaveRide(ctx.db, ctx.as('s2'), id, at), { ok: true });
    assert.deepEqual(await joinRide(ctx.db, ctx.as('s3'), id, at), { ok: true });
  });

  test('only the organizer closes, once; riders keep their seats', async () => {
    const ctx = await setup();
    const id = await post(ctx, 'student');
    await joinRide(ctx.db, ctx.as('s2'), id, at);
    assert.deepEqual(await closeRide(ctx.db, ctx.as('s2'), id, at), { ok: false, reason: 'not_organizer' });
    assert.deepEqual(await closeRide(ctx.db, ctx.as('student'), id, at), { ok: true });
    assert.deepEqual(await closeRide(ctx.db, ctx.as('student'), id, at), { ok: false, reason: 'already_closed' });
    const d = await getRideDetail(ctx.db, ctx.as('s2'), id, at);
    assert.equal(d.status, 'closed');
    assert.equal(d.memberCount, 2);
  });

  test('limit: joins per day count even if you leave again (SA-20)', async () => {
    const ctx = await setup();
    const ids = [];
    for (let i = 0; i <= RIDE_LIMITS.joinsPerDay; i++) {
      ids.push(await post(ctx, i % 2 ? 's2' : 's3', { departAt: `2026-11-${String(11 + i).padStart(2, '0')}T09:00` }, { now: new Date(NOW.getTime() - (RIDE_LIMITS.joinsPerDay + 1 - i) * 25 * HOUR) }));
    }
    for (const id of ids.slice(0, RIDE_LIMITS.joinsPerDay)) {
      assert.deepEqual(await joinRide(ctx.db, ctx.as('student'), id, at), { ok: true });
      await leaveRide(ctx.db, ctx.as('student'), id, at);
    }
    const r = await joinRide(ctx.db, ctx.as('student'), ids.at(-1), at);
    assert.match(r.limit, /joined 10 rides in the last 24 hours/);
    assert.deepEqual(await joinRide(ctx.db, ctx.as('student'), ids.at(-1), later(25)), { ok: true });
  });
});

describe('who sees what (data rules, SA-20)', () => {
  test('outside the ride: no names list, emails or flights, only counts and the organizer as "Sam R."', async () => {
    const ctx = await setup();
    const id = await post(ctx, 'student');
    await joinRide(ctx.db, ctx.as('s2'), id, at);
    const d = await getRideDetail(ctx.db, ctx.as('s3'), id, at);
    assert.equal(d.riders, null);
    assert.equal(d.activity, null);
    assert.equal(d.organizerName, 'Sam R.');
    assert.equal(d.memberCount, 2);
    assert.doesNotMatch(JSON.stringify(d), /@stanford\.edu/);
  });

  test('riders see each other\'s names and emails; each flight only to its owner and the organizer', async () => {
    const ctx = await setup();
    const id = await post(ctx, 'student');
    await joinRide(ctx.db, ctx.as('s2'), id, at);
    await joinRide(ctx.db, ctx.as('s3'), id, at);
    assert.deepEqual(await saveFlight(ctx.db, ctx.as('s2'), id, { flightNumber: 'ua 123' }, at), { ok: true, removed: false });

    const asS3 = await getRideDetail(ctx.db, ctx.as('s3'), id, at);
    assert.deepEqual(asS3.riders.map((r) => [r.name, r.email]), [
      ['Sam Rivera', 'test.student@stanford.edu'],
      ['Casey Park', 'test.student2@stanford.edu'],
      ['Riley Shah', 'test.student3@stanford.edu'],
    ]);
    assert.equal(asS3.riders[1].flight, 'hidden');
    assert.equal(asS3.riders[0].flight, 'hidden', "no flight looks the same as a hidden one, so riders can't tell who added one");
    assert.equal(asS3.riders[2].flight, null, 'their own: not added');
    assert.doesNotMatch(JSON.stringify(asS3), /UA123/);

    const asS2 = await getRideDetail(ctx.db, ctx.as('s2'), id, at);
    assert.deepEqual(asS2.riders[1].flight, { number: 'UA123', date: '2026-11-11', terminal: null });
    const asOrganizer = await getRideDetail(ctx.db, ctx.as('student'), id, at);
    assert.deepEqual(asOrganizer.riders[1].flight, { number: 'UA123', date: '2026-11-11', terminal: null });
  });

  test('the organizer sees who joined and left; nobody else does', async () => {
    const ctx = await setup();
    const id = await post(ctx, 'student');
    await joinRide(ctx.db, ctx.as('s2'), id, at);
    await leaveRide(ctx.db, ctx.as('s2'), id, later(1));
    await joinRide(ctx.db, ctx.as('s3'), id, later(2));
    const d = await getRideDetail(ctx.db, ctx.as('student'), id, at);
    assert.deepEqual(d.activity.map((a) => [a.name, a.action]), [['Riley S.', 'joined'], ['Casey P.', 'left'], ['Casey P.', 'joined']]);
    assert.equal((await getRideDetail(ctx.db, ctx.as('s3'), id, at)).activity, null);
  });

  test('flights: members of airport rides only, before departure; clearing removes it', async () => {
    const ctx = await setup();
    const airport = await post(ctx, 'student');
    const tahoe = await post(ctx, 's2', { destination: 'Tahoe', airport: '', direction: '' });
    assert.deepEqual(await saveFlight(ctx.db, ctx.as('s3'), airport, { flightNumber: 'UA1' }, at), { ok: false, reason: 'not_member' });
    assert.deepEqual(await saveFlight(ctx.db, ctx.as('s2'), tahoe, { flightNumber: 'UA1' }, at), { ok: false, reason: 'flight_not_airport' });
    assert.deepEqual(await saveFlight(ctx.db, ctx.as('student'), airport, { flightNumber: 'UA1' }, later(48)), { ok: false, reason: 'departed' });
    const bad = await saveFlight(ctx.db, ctx.as('student'), airport, { flightNumber: '12345' }, at);
    assert.ok(bad.errors.flightNumber);
    await saveFlight(ctx.db, ctx.as('student'), airport, { flightNumber: 'AS 33' }, at);
    assert.deepEqual(await saveFlight(ctx.db, ctx.as('student'), airport, { flightNumber: '', flightDate: '' }, at), { ok: true, removed: true });
    assert.equal((await getRideDetail(ctx.db, ctx.as('student'), airport, at)).riders[0].flight, null);
  });
});

describe('My rides', () => {
  test('posted, joined and past', async () => {
    const ctx = await setup();
    const posted = await post(ctx, 'student');
    const other = await post(ctx, 's2', { departAt: '2026-11-12T08:00' });
    await joinRide(ctx.db, ctx.as('student'), other, at);
    const past = await post(ctx, 's3', { departAt: '2026-11-09T13:00' });
    await joinRide(ctx.db, ctx.as('student'), past, at);
    const mine = await getMyRides(ctx.db, ctx.as('student'), later(2));
    assert.deepEqual(mine.posted.map((c) => c.id), [posted]);
    assert.deepEqual(mine.joined.map((c) => c.id), [other]);
    assert.deepEqual(mine.past.map((c) => c.id), [past]);
  });

  test('nothing yet: every list is empty', async () => {
    const ctx = await setup();
    assert.deepEqual(await getMyRides(ctx.db, ctx.as('student'), at), { posted: [], joined: [], past: [] });
  });
});

describe('encryption at rest', () => {
  test('nothing a student typed is stored in plain text', async () => {
    const ctx = await setup();
    const id = await post(ctx, 'student', { destination: 'SFO', originArea: 'Escondido Village', notes: 'Two big suitcases', estTotalFare: '80' });
    await joinRide(ctx.db, ctx.as('s2'), id, at);
    await saveFlight(ctx.db, ctx.as('s2'), id, { flightNumber: 'UA 123' }, at);
    const dump = JSON.stringify([
      ...(await ctx.db.query('select * from trips')),
      ...(await ctx.db.query('select * from trip_members')),
    ]);
    for (const plain of ['Escondido', 'suitcases', '8000', 'UA123']) assert.doesNotMatch(dump, new RegExp(plain));
    assert.match(dump, /rs2\./);
  });

  test('a ciphertext moved to another field or student fails instead of showing the wrong data', async () => {
    const ctx = await setup();
    const a = await post(ctx, 'student', { notes: 'from Sam' });
    const b = await post(ctx, 's2', { notes: 'from Casey', departAt: '2026-11-12T07:00' });
    await ctx.db.query('update trips set notes_enc = (select notes_enc from trips where id = $1) where id = $2', [a, b]);
    await assert.rejects(getRideDetail(ctx.db, ctx.as('s2'), b, at), /failed authentication/);
  });

  test('key rotation: old values still read, and re-encrypting moves them to the new key', async () => {
    const ctx = await setup();
    const id = await post(ctx, 'student', { notes: 'Rotate me' });
    const newKey = crypto.randomBytes(32).toString('hex');
    setMasterKeysForTests(newKey, [TEST_KEY]);
    assert.equal((await getRideDetail(ctx.db, ctx.as('student'), id, at)).notes, 'Rotate me');
    assert.equal(await reencryptAll(ctx.db), 1);
    assert.equal(await reencryptAll(ctx.db), 0);
    setMasterKeysForTests(newKey);
    assert.equal((await getRideDetail(ctx.db, ctx.as('student'), id, at)).notes, 'Rotate me');
  });
});

test('deleting an account deletes their rides, memberships, flights and activity (hard rule 5)', async () => {
  const ctx = await setup();
  const theirs = await post(ctx, 's2');
  await joinRide(ctx.db, ctx.as('s3'), theirs, at);
  const others = await post(ctx, 'student', { departAt: '2026-11-12T07:00' });
  await joinRide(ctx.db, ctx.as('s2'), others, at);
  await saveFlight(ctx.db, ctx.as('s2'), others, { flightNumber: 'UA1' }, at);

  const counts = await ctx.db.transaction(async (tx) => {
    const c = await deleteRideshareDataForUser(tx, ctx.ids.s2);
    await tx.query('delete from users where id = $1', [ctx.ids.s2]);
    return c;
  });
  assert.deepEqual(counts, { rides: 1, memberships: 1 });
  for (const sql of [
    'select count(*)::int as n from trips where organizer_id = $1',
    'select count(*)::int as n from trip_members where user_id = $1',
    'select count(*)::int as n from trip_activity where user_id = $1',
  ]) assert.equal((await ctx.db.query(sql, [ctx.ids.s2]))[0].n, 0);
  assert.equal(await getRideDetail(ctx.db, ctx.as('student'), theirs, at), null);
  assert.equal((await getRideDetail(ctx.db, ctx.as('student'), others, at)).memberCount, 1);
});

test('parseRideId', () => {
  assert.equal(parseRideId('12'), 12);
  for (const bad of ['0', '-1', '1.5', 'abc', '', '99999999999', undefined]) assert.equal(parseRideId(bad), null);
});

describe('security audit fixes', () => {
  test('RS-05: one unreadable ride is left out instead of breaking the feed', async () => {
    const ctx = await setup();
    const good = await post(ctx, 'student');
    const bad = await post(ctx, 's2', { departAt: '2026-11-12T07:00' });
    await ctx.db.query("update trips set notes_enc = 'rs1.deadbeef.AAAA' , fare_enc = 'rs1.deadbeef.AAAA' where id = $1", [bad]);
    await ctx.db.query("update trips set destination_enc = 'rs1.deadbeef.AAAA' where id = $1", [bad]);
    const feed = await listUpcomingRides(ctx.db, ctx.as('s3'), { now: NOW, to: null });
    assert.deepEqual(feed.map((c) => c.id), [good]);
  });

  test('RS-09: a ride that left over a day ago is only visible to its riders', async () => {
    const ctx = await setup();
    const id = await post(ctx, 'student');
    await joinRide(ctx.db, ctx.as('s2'), id, at);
    const twoDaysAfter = { now: new Date(NOW.getTime() + 3 * 24 * HOUR) };
    assert.equal(await getRideDetail(ctx.db, ctx.as('s3'), id, twoDaysAfter), null);
    assert.ok(await getRideDetail(ctx.db, ctx.as('s2'), id, twoDaysAfter));
    assert.ok(await getRideDetail(ctx.db, ctx.as('s3'), id, at), 'upcoming rides stay visible');
  });

  test("RS-08: a ciphertext moved between two of one organizer's rides fails to decrypt", async () => {
    const ctx = await setup();
    const a = await post(ctx, 'student', { notes: 'Ride A notes' });
    const b = await post(ctx, 'student', { notes: 'Ride B notes', departAt: '2026-11-12T07:00' });
    await ctx.db.query('update trips set notes_enc = (select notes_enc from trips where id = $1) where id = $2', [a, b]);
    await assert.rejects(getRideDetail(ctx.db, ctx.as('student'), b, at), /failed authentication/);
    assert.equal((await getRideDetail(ctx.db, ctx.as('student'), a, at)).notes, 'Ride A notes');
  });

  test("RS-08: a rider's flight moved to another ride they're on fails to decrypt", async () => {
    const ctx = await setup();
    const a = await post(ctx, 'student');
    const b = await post(ctx, 'student', { departAt: '2026-11-12T07:00' });
    await saveFlight(ctx.db, ctx.as('student'), a, { flightNumber: 'UA 1' }, at);
    await ctx.db.query(
      'update trip_members set flight_enc = (select flight_enc from trip_members where trip_id = $1 and user_id = $3) where trip_id = $2 and user_id = $3',
      [a, b, ctx.ids.student],
    );
    await assert.rejects(getRideDetail(ctx.db, ctx.as('student'), b, at), /failed authentication/);
  });

  test('RS-08: rs1 values still read, and reencryptAll upgrades them to rs2 with no key rotation', async () => {
    const ctx = await setup();
    const a = await post(ctx, 'student', { notes: 'Old notes A' });
    const b = await post(ctx, 'student', { notes: 'Old notes B', departAt: '2026-11-12T07:00' });
    const sam = ctx.ids.student;
    for (const [id, notes] of [[a, 'Old notes A'], [b, 'Old notes B']]) {
      await ctx.db.query(
        'update trips set destination_enc = $2, origin_area_enc = $3, notes_enc = $4, fare_enc = $5 where id = $1',
        [id, encryptRs1('SFO', 'destination', sam), encryptRs1('GSB campus', 'origin_area', sam), encryptRs1(notes, 'notes', sam), encryptRs1('8000', 'fare', sam)],
      );
    }
    await ctx.db.query('update trip_members set flight_enc = $3 where trip_id = $1 and user_id = $2', [
      a, sam, encryptRs1(JSON.stringify({ number: 'UA9', date: '2026-11-11', terminal: 'I' }), 'flight', sam),
    ]);

    const before = await getRideDetail(ctx.db, ctx.as('student'), a, at);
    assert.equal(before.notes, 'Old notes A');
    assert.equal(before.destination, 'SFO');
    assert.equal(before.estTotalFareCents, 8000);
    assert.deepEqual(before.riders[0].flight, { number: 'UA9', date: '2026-11-11', terminal: 'I' });

    // Same key throughout: this is only the format upgrade.
    assert.equal(await reencryptAll(ctx.db), 3); // two rides and one flight
    assert.equal(await reencryptAll(ctx.db), 0);
    const dump = JSON.stringify([
      ...(await ctx.db.query('select destination_enc, origin_area_enc, notes_enc, fare_enc from trips')),
      ...(await ctx.db.query('select flight_enc from trip_members where flight_enc is not null')),
    ]);
    assert.doesNotMatch(dump, /rs1\./);
    const after = await getRideDetail(ctx.db, ctx.as('student'), a, at);
    assert.equal(after.notes, 'Old notes A');
    assert.equal(after.originArea, 'GSB campus');
    assert.deepEqual(after.riders[0].flight, { number: 'UA9', date: '2026-11-11', terminal: 'I' });
    assert.equal((await getRideDetail(ctx.db, ctx.as('student'), b, at)).notes, 'Old notes B');

    // Now bound to their rides: a swap no longer decrypts.
    await ctx.db.query('update trips set notes_enc = (select notes_enc from trips where id = $1) where id = $2', [a, b]);
    await assert.rejects(getRideDetail(ctx.db, ctx.as('student'), b, at), /failed authentication/);
  });

  test('RS-07: re-encryption skips a value that changed after it was read', async () => {
    const ctx = await setup();
    const id = await post(ctx, 'student');
    const newKey = crypto.randomBytes(32).toString('hex');
    setMasterKeysForTests(newKey, [TEST_KEY]);
    // Simulate a save landing between the read and the write: the row now holds a value under the new key.
    const { encrypt } = await import('../../lib/rideshare/crypto.ts');
    const fresh = encrypt('Saved just now', 'notes', ctx.ids.student, id);
    const original = (await ctx.db.query('select notes_enc from trips where id = $1', [id]))[0].notes_enc;
    const realQuery = ctx.db.query.bind(ctx.db);
    let raced = false;
    ctx.db.query = async (sql, params) => {
      if (!raced && /^update trips set destination_enc/.test(sql.trim())) {
        raced = true;
        await realQuery('update trips set notes_enc = $2 where id = $1', [id, fresh]);
      }
      return realQuery(sql, params);
    };
    await reencryptAll(ctx.db);
    ctx.db.query = realQuery;
    const after = (await ctx.db.query('select notes_enc from trips where id = $1', [id]))[0].notes_enc;
    assert.equal(after, fresh, 'the newer save was kept');
    assert.notEqual(after, original);
    setMasterKeysForTests(TEST_KEY);
  });
});

describe('terminals (user test 2)', () => {
  test('a terminal is saved with the flight, encrypted, and shown only to the rider and the organizer', async () => {
    const ctx = await setup();
    const id = await post(ctx, 'student');
    await joinRide(ctx.db, ctx.as('s2'), id, at);
    await joinRide(ctx.db, ctx.as('s3'), id, at);
    assert.deepEqual(await saveFlight(ctx.db, ctx.as('s2'), id, { terminal: 'I' }, at), { ok: true, removed: false });
    assert.deepEqual((await getRideDetail(ctx.db, ctx.as('s2'), id, at)).riders[1].flight, { number: null, date: null, terminal: 'I' });
    assert.deepEqual((await getRideDetail(ctx.db, ctx.as('student'), id, at)).riders[1].flight, { number: null, date: null, terminal: 'I' });
    assert.equal((await getRideDetail(ctx.db, ctx.as('s3'), id, at)).riders[1].flight, 'hidden');
    const stored = (await ctx.db.query('select flight_enc from trip_members where trip_id = $1 and user_id = $2', [id, ctx.ids.s2]))[0].flight_enc;
    assert.match(stored, /^rs2\./);
    const bad = await saveFlight(ctx.db, ctx.as('s2'), id, { terminal: 'B' }, at);
    assert.ok(bad.errors.terminal);
  });

  test('flights saved before terminals existed still read, with no terminal', async () => {
    const ctx = await setup();
    const id = await post(ctx, 'student');
    const { encrypt } = await import('../../lib/rideshare/crypto.ts');
    await ctx.db.query('update trip_members set flight_enc = $3 where trip_id = $1 and user_id = $2', [
      id, ctx.ids.student, encrypt(JSON.stringify({ number: 'UA9', date: '2026-11-11' }), 'flight', ctx.ids.student, id),
    ]);
    assert.deepEqual((await getRideDetail(ctx.db, ctx.as('student'), id, at)).riders[0].flight, { number: 'UA9', date: '2026-11-11', terminal: null });
  });
});
