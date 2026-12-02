// Reads a calendar invite (.ics), such as the invite.ics attached to a
// Google Calendar invitation sent to the MBA blast list, so a student can
// share it on /events/share without typing it in.
//
// Deliberately small: one event per file (the first one that isn't a
// one-off change), times in UTC or Pacific time (or all day), and weekly or
// daily repeats with COUNT or UNTIL, EXDATE and changed or cancelled
// instances. Anything else is refused with a message, and the student can
// still fill in the form by hand. No network, no AI.
//
// The file is someone else's text: values are unescaped and trimmed here,
// checked again in share-event.ts, and shown as plain text.

import { pacificToUtc, utcToPacific } from './calendar.js';

const MAX_OCCURRENCES = 15;
const DAY_MS = 24 * 60 * 60 * 1000;
const PACIFIC_ZONES = ['America/Los_Angeles', 'US/Pacific', 'Pacific Standard Time', 'America/Tijuana'];
/** Where Google's invite boilerplate starts in a description. */
const BOILERPLATE = [/-::~:~::~:~:~/, /\n\s*Invitation from Google Calendar/i, /\n\s*Join with Google Meet/i, /\n\s*Reply for /i];

/**
 * @typedef {{ name: string, params: Record<string, string>, value: string }} Prop
 * @typedef {{ startsAt: Date, endsAt: Date }} Occurrence
 * @typedef {{
 *   ok: true,
 *   uid: string | null,
 *   title: string,
 *   description: string,
 *   location: string,
 *   url: string,
 *   organizer: string,
 *   cancelled: boolean,
 *   occurrences: Occurrence[],
 *   warnings: string[],
 * } | { ok: false, error: string }} InviteResult
 */

/** Lines with folding undone (RFC 5545 3.1). */
const unfold = (text) => text.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');

/** Splits on `sep` outside double quotes. */
function splitOutsideQuotes(s, sep) {
  const out = [];
  let quoted = false;
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '"') quoted = !quoted;
    else if (s[i] === sep && !quoted) {
      out.push(s.slice(start, i));
      start = i + 1;
    }
  }
  out.push(s.slice(start));
  return out;
}

/** @returns {Prop | null} */
function parseLine(line) {
  let quoted = false;
  let i = 0;
  for (; i < line.length; i++) {
    if (line[i] === '"') quoted = !quoted;
    else if (line[i] === ':' && !quoted) break;
  }
  if (i >= line.length) return null;
  const [name, ...rest] = splitOutsideQuotes(line.slice(0, i), ';');
  /** @type {Record<string, string>} */
  const params = {};
  for (const p of rest) {
    const eq = p.indexOf('=');
    if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, '');
  }
  return { name: name.toUpperCase(), params, value: line.slice(i + 1) };
}

const unescape = (v) => v.replace(/\\([\\;,nN])/g, (_, c) => (c === 'n' || c === 'N' ? '\n' : c));

/**
 * A DTSTART, DTEND, EXDATE or RECURRENCE-ID value as an instant.
 * @returns {{ at: Date, allDay: boolean } | { error: string }}
 */
function parseIcsDate(value, params) {
  const date = /^(\d{4})(\d{2})(\d{2})$/.exec(value);
  if (params.VALUE === 'DATE' || date) {
    if (!date) return { error: 'date' };
    return { at: pacificToUtc({ year: +date[1], month: +date[2], day: +date[3], hour: 0, minute: 0, second: 0 }), allDay: true };
  }
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(value);
  if (!m) return { error: 'date' };
  const [y, mo, d, h, mi, s] = m.slice(1, 7).map(Number);
  if (m[7] === 'Z') return { at: new Date(Date.UTC(y, mo - 1, d, h, mi, s)), allDay: false };
  const tz = params.TZID;
  if (tz && !PACIFIC_ZONES.includes(tz)) return { error: 'timezone' };
  try {
    return { at: pacificToUtc({ year: y, month: mo, day: d, hour: h, minute: mi, second: s }), allDay: false };
  } catch {
    return { error: 'date' };
  }
}

/** A DURATION like PT1H30M or P1D, in milliseconds, or null. */
function parseDuration(value) {
  const m = /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(value);
  if (!m || value === 'P' || value === 'PT') return null;
  const [w, d, h, mi, s] = m.slice(1).map((x) => Number(x ?? 0));
  return ((((w * 7 + d) * 24 + h) * 60 + mi) * 60 + s) * 1000;
}

/** The same Pacific wall time `days` later, so a weekly 8:30 pm stays 8:30 pm across daylight saving. */
function addPacificDays(at, days) {
  const p = utcToPacific(at);
  const shifted = new Date(Date.UTC(p.year, p.month - 1, p.day + days));
  return pacificToUtc({ ...p, year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() + 1, day: shifted.getUTCDate() });
}

/** Groups VEVENT properties, ignoring nested blocks such as VALARM. */
function readEvents(lines) {
  /** @type {Prop[][]} */
  const events = [];
  /** @type {Prop[] | null} */
  let current = null;
  let nested = 0;
  let method = '';
  for (const raw of lines) {
    const p = parseLine(raw);
    if (!p) continue;
    if (p.name === 'METHOD' && !current) method = p.value.trim().toUpperCase();
    if (p.name === 'BEGIN') {
      if (p.value.toUpperCase() === 'VEVENT' && !current) current = [];
      else if (current) nested++;
      continue;
    }
    if (p.name === 'END') {
      if (current && nested) nested--;
      else if (current && p.value.toUpperCase() === 'VEVENT') {
        events.push(current);
        current = null;
      }
      continue;
    }
    if (current && !nested) current.push(p);
  }
  return { events, method };
}

const first = (props, name) => props.find((p) => p.name === name);
const text = (props, name) => {
  const p = first(props, name);
  return p ? unescape(p.value).trim() : '';
};

/**
 * One VEVENT's own start and end.
 * @returns {{ start: Date, end: Date, allDay: boolean } | { error: string }}
 */
function eventTimes(props) {
  const dtstart = first(props, 'DTSTART');
  if (!dtstart) return { error: 'This invite has no start time.' };
  const start = parseIcsDate(dtstart.value.trim(), dtstart.params);
  if ('error' in start) return { error: start.error === 'timezone' ? TZ_ERROR : DATE_ERROR };
  const dtend = first(props, 'DTEND');
  let end;
  if (dtend) {
    const e = parseIcsDate(dtend.value.trim(), dtend.params);
    if ('error' in e) return { error: e.error === 'timezone' ? TZ_ERROR : DATE_ERROR };
    end = e.at;
  } else {
    const dur = first(props, 'DURATION');
    const ms = dur ? parseDuration(dur.value.trim()) : null;
    end = new Date(start.at.getTime() + (ms ?? (start.allDay ? DAY_MS : 60 * 60 * 1000)));
  }
  if (!(end > start.at)) return { error: 'This invite ends before it starts.' };
  return { start: start.at, end, allDay: start.allDay };
}

const TZ_ERROR = "This invite uses a time zone other than Pacific time. Fill in the form by hand.";
const DATE_ERROR = "We couldn't read the dates in this invite. Fill in the form by hand.";

/**
 * @param {string} ics the file's text
 * @param {{ now: Date }} options
 * @returns {InviteResult}
 */
export function readInvite(ics, { now }) {
  if (typeof ics !== 'string' || !/BEGIN:VCALENDAR/i.test(ics)) return { ok: false, error: "That isn't a calendar invite (.ics file)." };
  const { events, method } = readEvents(unfold(ics));
  if (events.length === 0) return { ok: false, error: 'This invite has no event in it.' };

  // The main event, if there is one; otherwise a single changed instance
  // (Google sends those alone, as "Updated invitation").
  const master = events.find((e) => !first(e, 'RECURRENCE-ID')) ?? events[0];
  const uid = text(master, 'UID') || null;
  const times = eventTimes(master);
  if ('error' in times) return { ok: false, error: times.error };
  const warnings = [];
  const duration = times.end.getTime() - times.start.getTime();

  /** @type {Occurrence[]} */
  let occurrences = [{ startsAt: times.start, endsAt: times.end }];
  const rrule = first(master, 'RRULE');
  if (rrule && !first(master, 'RECURRENCE-ID')) {
    const rule = Object.fromEntries(rrule.value.split(';').map((kv) => kv.split('=')).map(([k, v]) => [k.toUpperCase(), v ?? '']));
    const step = rule.FREQ === 'WEEKLY' ? 7 : rule.FREQ === 'DAILY' ? 1 : 0;
    const days = (rule.BYDAY ?? '').split(',').filter(Boolean);
    if (!step || days.length > 1 || rule.BYSETPOS || rule.BYMONTHDAY) {
      warnings.push('This invite repeats in a way we can’t read, so only its first date was added.');
    } else {
      const interval = Math.max(1, Number(rule.INTERVAL) || 1);
      const count = rule.COUNT ? Number(rule.COUNT) : Infinity;
      const until = rule.UNTIL ? parseIcsDate(rule.UNTIL, {}) : null;
      const untilAt = until && 'at' in until ? until.at.getTime() + (until.allDay ? DAY_MS - 1 : 0) : Infinity;
      const horizon = now.getTime() + 366 * DAY_MS;
      occurrences = [];
      for (let i = 0, at = times.start; i < count && i < 200; i++, at = addPacificDays(times.start, step * interval * i)) {
        if (at.getTime() > untilAt || at.getTime() > horizon) break;
        occurrences.push({ startsAt: at, endsAt: new Date(at.getTime() + duration) });
      }
      // The loop's first pass reuses times.start; later passes compute from it.
    }
    const excluded = new Set();
    for (const ex of master.filter((p) => p.name === 'EXDATE')) {
      for (const v of ex.value.split(',')) {
        const d = parseIcsDate(v.trim(), ex.params);
        if ('at' in d) excluded.add(d.at.getTime());
      }
    }
    occurrences = occurrences.filter((o) => !excluded.has(o.startsAt.getTime()));
  }

  // Changed or cancelled single instances of the same event.
  for (const override of events.filter((e) => e !== master && first(e, 'RECURRENCE-ID') && text(e, 'UID') === (uid ?? ''))) {
    const rid = first(override, 'RECURRENCE-ID');
    const d = parseIcsDate(rid.value.trim(), rid.params);
    if (!('at' in d)) continue;
    const idx = occurrences.findIndex((o) => o.startsAt.getTime() === d.at.getTime());
    const cancelled = text(override, 'STATUS').toUpperCase() === 'CANCELLED';
    const t = eventTimes(override);
    if (idx >= 0 && cancelled) occurrences.splice(idx, 1);
    else if (idx >= 0 && !('error' in t)) occurrences[idx] = { startsAt: t.start, endsAt: t.end };
  }

  occurrences = occurrences.filter((o) => o.endsAt.getTime() > now.getTime()).sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  if (occurrences.length === 0) return { ok: false, error: 'This event has already happened.' };
  if (occurrences.length > MAX_OCCURRENCES) {
    occurrences = occurrences.slice(0, MAX_OCCURRENCES);
    warnings.push(`Only the next ${MAX_OCCURRENCES} dates were added.`);
  }

  let description = text(master, 'DESCRIPTION');
  for (const re of BOILERPLATE) {
    const at = description.search(re);
    if (at >= 0) description = description.slice(0, at);
  }
  const organizer = first(master, 'ORGANIZER');
  return {
    ok: true,
    uid,
    title: text(master, 'SUMMARY'),
    description: description.trim().slice(0, 1000),
    location: text(master, 'LOCATION').slice(0, 200),
    url: text(master, 'URL'),
    organizer: organizer?.params.CN ? unescape(organizer.params.CN).trim() : '',
    cancelled: method === 'CANCEL' || text(master, 'STATUS').toUpperCase() === 'CANCELLED',
    occurrences,
    warnings,
  };
}
