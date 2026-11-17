// Source 1: events.stanford.edu, the public Localist JSON API (/api/2/).
//
// Imports the next 30 days of GSB-related events:
// - events from a GSB department, and
// - events located at the Knight Management Center (the GSB campus).
// Events Localist marks private or rejected are skipped; Localist's
// "canceled" becomes a cancelled event.
//
// GSB departments are looked up each run from /api/2/departments, so a new
// GSB center is picked up without a code change. A department counts as GSB
// when its name says so ("GSB", "Graduate School of Business"), when its
// website is on gsb.stanford.edu, or when it's in GSB_DEPARTMENT_NAMES.
//
// Localist returns one record per occurrence (event instance), so a
// recurring event becomes one GSB OS event per occurrence. external_id is the
// instance id.

import { cleanLine, excerpt } from './text.js';
import { categorize } from './categories.js';
import { addDays, pacificMidnight, pacificDate } from '../calendar.js';
import { importWindow, WINDOW_DAYS } from './shared.js';

export const ORIGIN = 'https://events.stanford.edu';
const PAGE_SIZE = 100;
const MAX_PAGES = 30; // 3,000 events: far more than 30 days ever has

/** GSB centers whose Localist name and website don't say GSB. */
export const GSB_DEPARTMENT_NAMES = Object.freeze(['Center for Social Innovation']);

/** Departments with "Knight" in the name that are not the GSB. */
const NOT_GSB = /knight initiative for brain resilience|knight-hennessy/i;

/**
 * Whether a Localist department is part of the GSB.
 * @param {{ name: string, url?: string | null }} department
 */
export function isGsbDepartment({ name, url }) {
  const n = name.trim();
  if (NOT_GSB.test(n)) return false;
  if (/\bGSB\b|Graduate School of Business/i.test(n)) return true;
  if (GSB_DEPARTMENT_NAMES.includes(n)) return true;
  try {
    const host = url ? new URL(url.startsWith('http') ? url : `https://${url}`).host.toLowerCase() : '';
    return host === 'gsb.stanford.edu' || host.endsWith('.gsb.stanford.edu');
  } catch {
    return false;
  }
}

// The Knight Management Center: its own name, the "GSB Knight - ..." venues,
// "Graduate School of Business" as a place, and its street addresses (Knight
// Way, 641–655 Jane Stanford Way). Not the SIEPR Gunn Building on Galvez St.
const KNIGHT_LOCATION = /knight management center|\bgsb knight\b|graduate school of business|\bknight way\b|\b6(?:4[1-9]|5[0-5]) jane stanford way\b/i;

/**
 * Whether a Localist event is at the Knight Management Center.
 * @param {LocalistEvent} e
 */
export function isAtKnightCenter(e) {
  return KNIGHT_LOCATION.test([e.location_name, e.location, e.address].filter(Boolean).join(' | '));
}

/**
 * @typedef {{
 *   id: number, title: string, url?: string | null, localist_url: string,
 *   location_name?: string | null, location?: string | null, room_number?: string | null, address?: string | null,
 *   experience?: string | null, status?: string, private?: boolean, rejected?: boolean,
 *   description_text?: string | null, description?: string | null,
 *   departments?: { id: number, name: string }[],
 *   filters?: { event_types?: { id: number, name: string }[] },
 *   event_instances: { event_instance: { id: number, start: string, end: string | null, all_day: boolean } }[],
 * }} LocalistEvent
 */

/** @typedef {import('./shared.js').ImportedEvent} ImportedEvent */

/**
 * The place's name without its street address: "Stanford Graduate School of
 * Business, 643 Jane Stanford Way, Stanford, CA 94305" → "Stanford Graduate
 * School of Business".
 * @param {string | null | undefined} raw
 */
export function locationName(raw) {
  const text = cleanLine(raw, 160);
  if (!text) return null;
  const street = text.search(/,\s*\d+[A-Za-z]?\s+\S/);
  return street > 0 ? text.slice(0, street) : text;
}

/**
 * Start and end of one occurrence. All-day events run midnight to midnight
 * Pacific; a missing end means one hour.
 * @param {{ start: string, end: string | null, all_day: boolean }} instance
 */
export function instanceTimes(instance) {
  const startsAt = new Date(instance.start);
  if (Number.isNaN(startsAt.getTime())) return null;
  let endsAt = instance.end ? new Date(instance.end) : null;
  if (instance.all_day) {
    const day = pacificDate(startsAt);
    const start = pacificMidnight(day);
    const lastDay = endsAt && endsAt > startsAt ? pacificDate(new Date(endsAt.getTime() - 1)) : day;
    return { startsAt: start, endsAt: pacificMidnight(addDays(lastDay, 1)), allDay: true };
  }
  if (!endsAt || Number.isNaN(endsAt.getTime()) || endsAt <= startsAt) endsAt = new Date(startsAt.getTime() + 60 * 60 * 1000);
  return { startsAt, endsAt, allDay: false };
}

/**
 * Turns Localist events into GSB OS events, keeping only GSB ones.
 * @param {LocalistEvent[]} events
 * @param {Set<number>} gsbDepartmentIds
 * @returns {{ events: ImportedEvent[], skipped: { private: number, rejected: number, notGsb: number } }}
 */
export function mapLocalistEvents(events, gsbDepartmentIds) {
  const skipped = { private: 0, rejected: 0, notGsb: 0 };
  /** @type {ImportedEvent[]} */
  const out = [];
  for (const e of events) {
    if (e.private) { skipped.private++; continue; }
    if (e.rejected) { skipped.rejected++; continue; }
    const departments = e.departments ?? [];
    const fromGsb = departments.some((d) => gsbDepartmentIds.has(d.id));
    if (!fromGsb && !isAtKnightCenter(e)) { skipped.notGsb++; continue; }
    for (const { event_instance: instance } of e.event_instances ?? []) {
      const times = instanceTimes(instance);
      const title = cleanLine(e.title, 120);
      if (!times || !title) continue;
      const place = locationName(e.location_name || e.location);
      const room = cleanLine(e.room_number, 60);
      out.push({
        source: 'stanford_events',
        externalId: String(instance.id),
        externalUrl: e.localist_url,
        title,
        startsAt: times.startsAt,
        endsAt: times.endsAt,
        location: place ? (room ? `${place}, ${room}` : place) : e.experience === 'virtual' ? 'Online' : null,
        description: excerpt(e.description_text ?? e.description),
        status: e.status === 'canceled' || e.status === 'cancelled' ? 'cancelled' : 'scheduled',
        category: categorize({
          title,
          source: 'stanford_events',
          types: (e.filters?.event_types ?? []).map((t) => t.name),
          departments: departments.map((d) => d.name),
        }).category,
      });
    }
  }
  return { events: out, skipped };
}

/**
 * Fetches and maps the next 30 days of GSB events.
 * @param {Pick<import('./http.js').PoliteClient, 'getJson'>} client
 * @param {{ now: Date }} options
 */
export async function fetchStanfordEvents(client, { now }) {
  const departments = await fetchAllPages(client, `${ORIGIN}/api/2/departments`, 'departments');
  const gsb = departments.map((d) => d.department).filter(isGsbDepartment);
  const { firstDay } = importWindow(now);
  const raw = await fetchAllPages(
    client,
    `${ORIGIN}/api/2/events?start=${firstDay}&days=${WINDOW_DAYS}`,
    'events',
  );
  const mapped = mapLocalistEvents(raw.map((r) => r.event), new Set(gsb.map((d) => d.id)));
  return {
    ...mapped,
    seen: raw.length,
    gsbDepartments: gsb.map((d) => d.name.trim()),
  };
}

/**
 * Every page of a Localist list.
 * @param {Pick<import('./http.js').PoliteClient, 'getJson'>} client
 * @param {string} base
 * @param {string} key
 * @returns {Promise<any[]>}
 */
async function fetchAllPages(client, base, key) {
  const all = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const sep = base.includes('?') ? '&' : '?';
    const body = await client.getJson(`${base}${sep}pp=${PAGE_SIZE}&page=${page}`);
    const items = body?.[key];
    if (!Array.isArray(items)) throw new Error(`Unexpected response from ${base}: no "${key}" list`);
    all.push(...items);
    const total = Number(body.page?.total ?? 1);
    if (page >= total || items.length === 0) return all;
  }
  return all;
}
