// "Add to calendar" links for Google Calendar and Outlook.com, from the same
// data as the .ics file (calendarFields() is shared with ics.js).
//
// Pure functions, no dependencies.
// - Timed events: Pacific wall-clock times with the time zone named
//   (Google: ctz=America/Los_Angeles; Outlook: an ISO time with the Pacific
//   offset for that date), so both sides of a daylight-saving change are right.
// - All-day events (midnight to midnight Pacific, see isAllDay()): dates only,
//   end date exclusive, so "Fri, Nov 20–Sat, Nov 21" is 20261120/20261122.
// - Every value is percent-encoded with encodeURIComponent (spaces as %20,
//   never "+", which Outlook shows literally).
// - The description is short (at most 300 characters) and ends with a link
//   back to the event page. No organizer or attendee names.

import { TIME_ZONE, pacificDate, pacificOffsetMinutes, utcToPacific } from './calendar.js';
import { isAllDay } from './format.js';

/** Longest description put in a link (the .ics file keeps the full one). */
export const LINK_DESCRIPTION_MAX = 300;

/**
 * @typedef {{
 *   title: string,
 *   description: string | null,
 *   location: string | null,
 *   startsAt: Date,
 *   endsAt: Date,
 * }} CalendarEvent
 */

/**
 * What every calendar gets: title, times, all-day or not, location, and a
 * description that ends with the event page's URL.
 * @param {CalendarEvent} event
 * @param {{ url: string, descriptionMax?: number }} options
 */
export function calendarFields(event, { url, descriptionMax = Infinity }) {
  const text = event.description?.trim() || null;
  const short = text && text.length > descriptionMax ? `${cutAtWord(text, descriptionMax)}…` : text;
  return {
    title: event.title,
    location: event.location?.trim() || null,
    description: [short, `Event page: ${url}`].filter(Boolean).join('\n\n'),
    startsAt: event.startsAt,
    endsAt: event.endsAt,
    allDay: isAllDay(event.startsAt, event.endsAt),
    url,
  };
}

/**
 * Google Calendar's "add event" page, pre-filled.
 * @param {CalendarEvent} event
 * @param {{ url: string }} options `url` is the event page's full URL
 */
export function googleCalendarUrl(event, { url }) {
  const f = calendarFields(event, { url, descriptionMax: LINK_DESCRIPTION_MAX });
  const dates = f.allDay
    ? `${dateStamp(f.startsAt)}/${dateStamp(f.endsAt)}`
    : `${wallStamp(f.startsAt)}/${wallStamp(f.endsAt)}`;
  return withQuery('https://calendar.google.com/calendar/render', [
    ['action', 'TEMPLATE'],
    ['text', f.title],
    ['dates', dates],
    ...(f.allDay ? [] : [['ctz', TIME_ZONE]]),
    ...(f.location ? [['location', f.location]] : []),
    ['details', f.description],
  ]);
}

/**
 * Outlook.com's "new event" page, pre-filled.
 * @param {CalendarEvent} event
 * @param {{ url: string }} options `url` is the event page's full URL
 */
export function outlookCalendarUrl(event, { url }) {
  const f = calendarFields(event, { url, descriptionMax: LINK_DESCRIPTION_MAX });
  return withQuery('https://outlook.live.com/calendar/0/action/compose', [
    ['path', '/calendar/action/compose'],
    ['rru', 'addevent'],
    ['subject', f.title],
    ['startdt', f.allDay ? dateIso(f.startsAt) : offsetIso(f.startsAt)],
    ['enddt', f.allDay ? dateIso(f.endsAt) : offsetIso(f.endsAt)],
    ...(f.allDay ? [['allday', 'true']] : []),
    ...(f.location ? [['location', f.location]] : []),
    ['body', f.description],
  ]);
}

/**
 * @param {string} base
 * @param {string[][]} params
 */
function withQuery(base, params) {
  return `${base}?${params.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`;
}

/** @param {string} text @param {number} max */
function cutAtWord(text, max) {
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return (space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:–—-]+$/, '');
}

const pad = (/** @type {number} */ n) => String(n).padStart(2, '0');

/** "20261117T120000": Pacific wall-clock time. @param {Date} instant */
function wallStamp(instant) {
  const p = utcToPacific(instant);
  return `${p.year}${pad(p.month)}${pad(p.day)}T${pad(p.hour)}${pad(p.minute)}${pad(p.second)}`;
}

/** "20261120": the Pacific date. @param {Date} instant */
function dateStamp(instant) {
  const d = pacificDate(instant);
  return `${d.year}${pad(d.month)}${pad(d.day)}`;
}

/** "2026-11-20": the Pacific date. @param {Date} instant */
function dateIso(instant) {
  const d = pacificDate(instant);
  return `${d.year}-${pad(d.month)}-${pad(d.day)}`;
}

/** "2026-11-17T12:00:00-08:00": Pacific time with its offset. @param {Date} instant */
function offsetIso(instant) {
  const p = utcToPacific(instant);
  const offset = pacificOffsetMinutes(instant);
  const sign = offset < 0 ? '-' : '+';
  const abs = Math.abs(offset);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}:${pad(p.second)}${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}
