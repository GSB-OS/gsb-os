import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  utcToPacific,
  pacificToUtc,
  pacificOffsetMinutes,
  pacificDateKey,
  monthGrid,
  monthGridRange,
  weekRange,
  dayRange,
  weekdayMondayFirst,
  addDays,
  dateKey,
  parseMonthParam,
  parseDateParam,
  parseDateTimeLocal,
} from '../../lib/events/calendar.js';

const HOUR_MS = 60 * 60 * 1000;
const utc = (iso) => new Date(iso);

// US daylight saving dates used below:
//   2026: starts Sun 8 Mar, ends Sun 1 Nov
//   2027: starts Sun 14 Mar, ends Sun 7 Nov

describe('utcToPacific', () => {
  test('PST in winter (UTC-8)', () => {
    assert.deepEqual(utcToPacific(utc('2026-01-15T20:00:00Z')), {
      year: 2026, month: 1, day: 15, hour: 12, minute: 0, second: 0,
    });
  });

  test('PDT in summer (UTC-7)', () => {
    assert.deepEqual(utcToPacific(utc('2026-07-04T19:00:00Z')), {
      year: 2026, month: 7, day: 4, hour: 12, minute: 0, second: 0,
    });
  });

  test('midnight is hour 0, not 24', () => {
    assert.equal(utcToPacific(utc('2026-11-10T08:00:00Z')).hour, 0);
  });

  test('evening in Pacific is the previous UTC day', () => {
    assert.equal(pacificDateKey(utc('2026-11-10T07:30:00Z')), '2026-11-09');
    assert.equal(pacificDateKey(utc('2026-11-10T08:00:00Z')), '2026-11-10');
  });

  test('fall back: 01:30 happens twice, an hour apart', () => {
    const first = utcToPacific(utc('2026-11-01T08:30:00Z'));
    const second = utcToPacific(utc('2026-11-01T09:30:00Z'));
    assert.equal(first.hour, 1);
    assert.equal(second.hour, 1);
    assert.equal(pacificOffsetMinutes(utc('2026-11-01T08:30:00Z')), -420);
    assert.equal(pacificOffsetMinutes(utc('2026-11-01T09:30:00Z')), -480);
  });

  test('spring forward: 01:59 is followed by 03:00', () => {
    assert.equal(utcToPacific(utc('2026-03-08T09:59:00Z')).hour, 1);
    assert.equal(utcToPacific(utc('2026-03-08T10:00:00Z')).hour, 3);
  });

  test('rejects an invalid Date', () => {
    assert.throws(() => utcToPacific(new Date('nope')), TypeError);
  });
});

describe('pacificToUtc', () => {
  test('ordinary times in both seasons', () => {
    assert.equal(
      pacificToUtc({ year: 2026, month: 1, day: 15, hour: 12, minute: 0 }).toISOString(),
      '2026-01-15T20:00:00.000Z',
    );
    assert.equal(
      pacificToUtc({ year: 2026, month: 7, day: 4, hour: 12, minute: 0 }).toISOString(),
      '2026-07-04T19:00:00.000Z',
    );
  });

  test('just before and after each change', () => {
    const at = (month, day, hour, minute) =>
      pacificToUtc({ year: 2026, month, day, hour, minute }).toISOString();
    assert.equal(at(3, 8, 1, 59), '2026-03-08T09:59:00.000Z'); // still PST
    assert.equal(at(3, 8, 3, 0), '2026-03-08T10:00:00.000Z'); // now PDT
    assert.equal(at(11, 1, 0, 59), '2026-11-01T07:59:00.000Z'); // still PDT
    assert.equal(at(11, 1, 2, 0), '2026-11-01T10:00:00.000Z'); // now PST
  });

  describe('fall back overlap (01:30 on 1 Nov 2026)', () => {
    const local = { year: 2026, month: 11, day: 1, hour: 1, minute: 30 };
    test('compatible and earlier pick the first (PDT)', () => {
      assert.equal(pacificToUtc(local).toISOString(), '2026-11-01T08:30:00.000Z');
      assert.equal(
        pacificToUtc(local, { disambiguation: 'earlier' }).toISOString(),
        '2026-11-01T08:30:00.000Z',
      );
    });
    test('later picks the second (PST)', () => {
      assert.equal(
        pacificToUtc(local, { disambiguation: 'later' }).toISOString(),
        '2026-11-01T09:30:00.000Z',
      );
    });
    test('reject throws', () => {
      assert.throws(() => pacificToUtc(local, { disambiguation: 'reject' }), RangeError);
    });
  });

  describe("spring forward gap (02:30 on 8 Mar 2026 doesn't exist)", () => {
    const local = { year: 2026, month: 3, day: 8, hour: 2, minute: 30 };
    test('compatible and later move it to 03:30 PDT', () => {
      for (const d of /** @type {const} */ (['compatible', 'later'])) {
        const t = pacificToUtc(local, { disambiguation: d });
        assert.equal(t.toISOString(), '2026-03-08T10:30:00.000Z');
        assert.equal(utcToPacific(t).hour, 3);
      }
    });
    test('earlier moves it to 01:30 PST', () => {
      const t = pacificToUtc(local, { disambiguation: 'earlier' });
      assert.equal(t.toISOString(), '2026-03-08T09:30:00.000Z');
      assert.equal(utcToPacific(t).hour, 1);
    });
    test('reject throws', () => {
      assert.throws(() => pacificToUtc(local, { disambiguation: 'reject' }), RangeError);
    });
  });

  test('round trip every 30 minutes across 2026 and 2027', () => {
    const start = Date.parse('2026-01-01T00:00:00Z');
    const end = Date.parse('2028-01-01T00:00:00Z');
    for (let ms = start; ms < end; ms += HOUR_MS / 2) {
      const instant = new Date(ms);
      const local = utcToPacific(instant);
      // In the fall-back hour the second (PST) instant needs 'later'.
      const back = pacificToUtc(local);
      const backLater = pacificToUtc(local, { disambiguation: 'later' });
      assert.ok(
        back.getTime() === ms || backLater.getTime() === ms,
        `round trip failed at ${instant.toISOString()}`,
      );
    }
  });
});

describe('monthGrid', () => {
  test('November 2026: starts Mon 26 Oct, ends Sun 6 Dec, 6 rows', () => {
    const weeks = monthGrid(2026, 11);
    assert.equal(weeks.length, 6);
    assert.equal(weeks[0][0].key, '2026-10-26');
    assert.equal(weeks[0][0].inMonth, false);
    assert.equal(weeks[0][6].key, '2026-11-01');
    assert.equal(weeks[0][6].inMonth, true);
    assert.equal(weeks[5][0].key, '2026-11-30');
    assert.equal(weeks[5][6].key, '2026-12-06');
    assert.equal(weeks[5][6].inMonth, false);
  });

  test('February 2027 starts on a Monday and fits in 4 rows', () => {
    const weeks = monthGrid(2027, 2);
    assert.equal(weeks.length, 4);
    assert.equal(weeks[0][0].key, '2027-02-01');
    assert.equal(weeks[3][6].key, '2027-02-28');
    assert.ok(weeks.flat().every((d) => d.inMonth));
  });

  test('leap February 2028 has 29 in-month days', () => {
    const days = monthGrid(2028, 2).flat().filter((d) => d.inMonth);
    assert.equal(days.length, 29);
  });

  test('December 2026 spills into January 2027', () => {
    const weeks = monthGrid(2026, 12);
    const last = weeks[weeks.length - 1][6];
    assert.equal(last.key, '2027-01-03');
  });

  test('every row is Monday to Sunday and days are consecutive', () => {
    for (let month = 1; month <= 12; month++) {
      const days = monthGrid(2026, month).flat();
      assert.equal(days.length % 7, 0);
      assert.equal(weekdayMondayFirst(days[0]), 0);
      for (let i = 1; i < days.length; i++) {
        assert.equal(days[i].key, dateKey(addDays(days[i - 1], 1)));
      }
      assert.equal(days.filter((d) => d.inMonth).length, new Date(Date.UTC(2026, month, 0)).getUTCDate());
    }
  });

  test('rejects an invalid month', () => {
    assert.throws(() => monthGrid(2026, 13), RangeError);
    assert.throws(() => monthGrid(2026, 0), RangeError);
  });

  test('monthGridRange covers the visible grid in UTC', () => {
    const { start, end } = monthGridRange(2026, 11);
    assert.equal(start.toISOString(), '2026-10-26T07:00:00.000Z'); // PDT midnight
    assert.equal(end.toISOString(), '2026-12-07T08:00:00.000Z'); // PST midnight
  });
});

describe('weekRange', () => {
  test('a Wednesday maps to its Monday–Sunday week', () => {
    const { days, start, end } = weekRange({ year: 2026, month: 11, day: 11 });
    assert.deepEqual(days[0], { year: 2026, month: 11, day: 9 });
    assert.deepEqual(days[6], { year: 2026, month: 11, day: 15 });
    assert.equal(start.toISOString(), '2026-11-09T08:00:00.000Z');
    assert.equal(end.toISOString(), '2026-11-16T08:00:00.000Z');
  });

  test('Sunday belongs to the week that started the Monday before', () => {
    const { days } = weekRange({ year: 2026, month: 11, day: 15 });
    assert.deepEqual(days[0], { year: 2026, month: 11, day: 9 });
  });

  test('fall-back week is 169 hours long', () => {
    const { start, end } = weekRange({ year: 2026, month: 11, day: 1 });
    assert.equal(start.toISOString(), '2026-10-26T07:00:00.000Z');
    assert.equal(end.toISOString(), '2026-11-02T08:00:00.000Z');
    assert.equal((end.getTime() - start.getTime()) / HOUR_MS, 169);
  });

  test('spring-forward week is 167 hours long', () => {
    const { start, end } = weekRange({ year: 2026, month: 3, day: 8 });
    assert.equal((end.getTime() - start.getTime()) / HOUR_MS, 167);
  });

  test('week crossing New Year', () => {
    const { days } = weekRange({ year: 2027, month: 1, day: 1 });
    assert.equal(days[0].year, 2026);
    assert.deepEqual(days[0], { year: 2026, month: 12, day: 28 });
    assert.deepEqual(days[6], { year: 2027, month: 1, day: 3 });
  });
});

describe('dayRange', () => {
  test('today plus the next 7 days (home dashboard)', () => {
    const { start, end } = dayRange({ year: 2026, month: 11, day: 9 }, 8);
    assert.equal(start.toISOString(), '2026-11-09T08:00:00.000Z');
    assert.equal(end.toISOString(), '2026-11-17T08:00:00.000Z');
  });

  test('a single DST day is 25 hours long', () => {
    const { start, end } = dayRange({ year: 2026, month: 11, day: 1 }, 1);
    assert.equal((end.getTime() - start.getTime()) / HOUR_MS, 25);
  });
});

describe('query parameter parsing', () => {
  test('parseMonthParam', () => {
    assert.deepEqual(parseMonthParam('2026-11'), { year: 2026, month: 11 });
    assert.equal(parseMonthParam('2026-13'), null);
    assert.equal(parseMonthParam('2026-1'), null);
    assert.equal(parseMonthParam(undefined), null);
    assert.equal(parseMonthParam(['2026-11']), null);
  });

  test('parseDateParam rejects impossible dates', () => {
    assert.deepEqual(parseDateParam('2026-11-09'), { year: 2026, month: 11, day: 9 });
    assert.equal(parseDateParam('2026-02-30'), null);
    assert.equal(parseDateParam('2026-11-9'), null);
    assert.deepEqual(parseDateParam('2028-02-29'), { year: 2028, month: 2, day: 29 });
    assert.equal(parseDateParam('2027-02-29'), null);
  });

  test('parseDateTimeLocal', () => {
    assert.deepEqual(parseDateTimeLocal('2026-11-09T18:30'), {
      year: 2026, month: 11, day: 9, hour: 18, minute: 30, second: 0,
    });
    assert.equal(parseDateTimeLocal('2026-11-09T24:00'), null);
    assert.equal(parseDateTimeLocal('2026-11-09 18:30'), null);
    assert.equal(parseDateTimeLocal('2026-11-09T18:30Z'), null);
    assert.equal(parseDateTimeLocal(42), null);
  });
});

