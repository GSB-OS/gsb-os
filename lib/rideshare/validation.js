// Input validation for posting trips and adding flight details.
//
// Pure functions, no dependencies. Rules come from docs/modules/rideshare.md
// ("Data rules" and "Server rules"). Messages are written to be shown to
// students as is.

import { parsePacificDateTimeLocal, pacificDateKey } from './time.js';

export const AIRPORTS = /** @type {const} */ (['SFO', 'SJC', 'OAK']);
export const DIRECTIONS = /** @type {const} */ (['to_airport', 'from_airport']);
export const TRANSPORTS = /** @type {const} */ (['rideshare', 'own_car']);

/**
 * Each airport's passenger terminals, as [code, label], for the terminal
 * drop-down on a rider's flight (user test 2: riders wanted to say which
 * terminal they fly from).
 */
export const TERMINALS = Object.freeze({
  SFO: Object.freeze([['1', 'Terminal 1'], ['2', 'Terminal 2'], ['3', 'Terminal 3'], ['I', 'International Terminal']]),
  SJC: Object.freeze([['A', 'Terminal A'], ['B', 'Terminal B']]),
  OAK: Object.freeze([['1', 'Terminal 1'], ['2', 'Terminal 2']]),
});

/**
 * "Terminal 2", or null if the code isn't one of that airport's terminals.
 * @param {string | null} airport
 * @param {string | null} code
 */
export function terminalLabel(airport, code) {
  if (!airport || !code) return null;
  const list = /** @type {readonly (readonly [string, string])[] | undefined} */ (TERMINALS[/** @type {keyof typeof TERMINALS} */ (airport)]);
  return list?.find(([c]) => c === code)?.[1] ?? null;
}

/** Suggested destinations, shown as chips and used as browse filters. */
export const DESTINATION_PRESETS = Object.freeze(['SFO', 'SJC', 'OAK', 'San Francisco', 'Tahoe']);

export const LIMITS = Object.freeze({
  placeMin: 2,
  placeMax: 80,
  notesMax: 500,
  flexMax: 120,
  peopleMin: 2,
  peopleMax: 6,
  peopleDefault: 4,
  fareMaxCents: 100000, // $1,000
  daysAhead: 180,
});

/**
 * Raw form input. `departAt` is a Date or a `datetime-local` string
 * ('YYYY-MM-DDTHH:mm'), read as Pacific time. Empty strings mean "not given".
 * @typedef {{
 *   destination?: unknown,
 *   originArea?: unknown,
 *   departAt?: unknown,
 *   flexMinutes?: unknown,
 *   maxPeople?: unknown,
 *   transport?: unknown,
 *   estTotalFare?: unknown,
 *   notes?: unknown,
 *   airport?: unknown,
 *   direction?: unknown,
 * }} TripInput
 */

/**
 * Cleaned trip fields, ready for the database. The fare is in cents.
 * @typedef {{
 *   destination: string,
 *   originArea: string,
 *   departAt: Date,
 *   flexMinutes: number | null,
 *   maxPeople: number,
 *   transport: typeof TRANSPORTS[number] | null,
 *   estTotalFareCents: number | null,
 *   notes: string | null,
 *   airport: typeof AIRPORTS[number] | null,
 *   direction: typeof DIRECTIONS[number] | null,
 * }} TripFields
 */

/**
 * @typedef {{ ok: true, value: TripFields } | { ok: false, errors: Partial<Record<keyof TripInput, string>> }} TripValidationResult
 */

/**
 * Validate the post-a-ride form. `now` is passed in so tests are
 * deterministic.
 * @param {TripInput} input
 * @param {{ now: Date }} options
 * @returns {TripValidationResult}
 */
export function validateTrip(input, { now }) {
  /** @type {Partial<Record<keyof TripInput, string>>} */
  const errors = {};

  const destination = cleanText(input.destination);
  if (!destination) errors.destination = 'Enter a destination.';
  else if (destination.length < LIMITS.placeMin || destination.length > LIMITS.placeMax) {
    errors.destination = `Destination must be ${LIMITS.placeMin}–${LIMITS.placeMax} characters.`;
  } else if (looksLikeStreetAddress(destination)) {
    errors.destination = 'Use a general place, like "San Francisco", not a street address.';
  } else {
    // Places are shown to everyone, so they get the same screening as notes (audit RS-02).
    const problem = contactInfoProblem(destination);
    if (problem) errors.destination = problem;
  }

  const originArea = cleanText(input.originArea);
  if (!originArea) errors.originArea = 'Enter where you’re leaving from, like "GSB campus".';
  else if (originArea.length < LIMITS.placeMin || originArea.length > LIMITS.placeMax) {
    errors.originArea = `Leaving from must be ${LIMITS.placeMin}–${LIMITS.placeMax} characters.`;
  } else if (looksLikeStreetAddress(originArea)) {
    errors.originArea = 'Use a general area, like "GSB campus", not a street address.';
  } else {
    const problem = contactInfoProblem(originArea);
    if (problem) errors.originArea = problem;
  }

  /** @type {Date | null} */
  let departAt = null;
  if (input.departAt instanceof Date) departAt = Number.isNaN(input.departAt.getTime()) ? null : input.departAt;
  else if (typeof input.departAt === 'string' && input.departAt.trim()) {
    departAt = parsePacificDateTimeLocal(input.departAt.trim());
  }
  if (!departAt) errors.departAt = 'Choose a date and time.';
  else if (departAt.getTime() <= now.getTime()) errors.departAt = 'Choose a time in the future.';
  else if (departAt.getTime() > now.getTime() + LIMITS.daysAhead * 24 * 60 * 60 * 1000) {
    errors.departAt = `Choose a time in the next ${LIMITS.daysAhead} days.`;
  }

  const flexMinutes = optionalInteger(input.flexMinutes);
  if (flexMinutes === undefined || (flexMinutes !== null && (flexMinutes < 0 || flexMinutes > LIMITS.flexMax))) {
    errors.flexMinutes = `Flexibility must be 0–${LIMITS.flexMax} minutes.`;
  }

  const people = optionalInteger(input.maxPeople);
  const maxPeople = people === null ? LIMITS.peopleDefault : people;
  if (maxPeople === undefined || maxPeople < LIMITS.peopleMin || maxPeople > LIMITS.peopleMax) {
    errors.maxPeople = `Group size must be ${LIMITS.peopleMin}–${LIMITS.peopleMax} people, including you.`;
  }

  const transport = optionalChoice(input.transport, TRANSPORTS);
  if (transport === undefined) errors.transport = 'Choose rideshare or own car.';

  const estTotalFareCents = parseFare(input.estTotalFare);
  if (estTotalFareCents === undefined) {
    errors.estTotalFare = `Enter the fare in dollars, up to $${(LIMITS.fareMaxCents / 100).toLocaleString('en-US')}. Leave it empty if you're not sure.`;
  }

  const notes = cleanText(input.notes);
  if (notes.length > LIMITS.notesMax) errors.notes = `Notes can be at most ${LIMITS.notesMax} characters.`;
  else {
    const problem = contactInfoProblem(notes);
    if (problem) errors.notes = problem;
  }

  const airport = optionalChoice(typeof input.airport === 'string' ? input.airport.toUpperCase() : input.airport, AIRPORTS);
  if (airport === undefined) errors.airport = 'Choose SFO, SJC or OAK.';
  const direction = optionalChoice(input.direction, DIRECTIONS);
  // Both or neither: an airport trip needs a direction, and a direction needs an airport.
  if (direction === undefined || (airport && !direction)) errors.direction = 'Choose to or from the airport.';
  else if (direction && airport === null) errors.airport = 'Choose an airport.';

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      destination,
      originArea,
      departAt: /** @type {Date} */ (departAt),
      flexMinutes: /** @type {number | null} */ (flexMinutes),
      maxPeople: /** @type {number} */ (maxPeople),
      transport: transport ?? null,
      estTotalFareCents: /** @type {number | null} */ (estTotalFareCents),
      notes: notes || null,
      airport: airport ?? null,
      direction: direction ?? null,
    },
  };
}

/**
 * @typedef {{ flightNumber?: unknown, flightDate?: unknown, terminal?: unknown }} FlightInput
 * @typedef {{ flightNumber: string | null, flightDate: string | null, terminal: string | null }} FlightFields
 */

/**
 * Validate a member's own flight details. Only for airport trips. The number
 * is normalized ("ua 123" → "UA123"). The date defaults to the trip's day and
 * must be within a day of it (red-eyes and late pickups).
 * @param {FlightInput} input
 * @param {{ airport: string | null, departAt: Date }} trip
 * @returns {{ ok: true, value: FlightFields } | { ok: false, errors: Partial<Record<keyof FlightInput, string>> }}
 */
export function validateFlight(input, trip) {
  const raw = cleanText(input.flightNumber).replace(/\s+/g, '').toUpperCase();
  const dateRaw = cleanText(input.flightDate);
  const terminalRaw = cleanText(input.terminal);
  if (!raw && !dateRaw && !terminalRaw) return { ok: true, value: { flightNumber: null, flightDate: null, terminal: null } };
  if (!trip.airport) return { ok: false, errors: { flightNumber: 'Flight details are only for airport rides.' } };

  /** @type {Partial<Record<keyof FlightInput, string>>} */
  const errors = {};

  // The terminal can be given on its own (the flight number may not be known yet).
  const terminal = terminalRaw || null;
  if (terminal && !terminalLabel(trip.airport, terminal)) errors.terminal = `Choose one of ${trip.airport}'s terminals.`;

  /** @type {string | null} */
  let flightNumber = null;
  /** @type {string | null} */
  let flightDate = null;
  if (raw || dateRaw) {
    const m = /^([A-Z0-9]{2})(\d{1,4})([A-Z]?)$/.exec(raw);
    if (!raw) errors.flightNumber = 'Enter a flight number, like UA 123.';
    else if (!m || /^\d\d$/.test(m[1])) errors.flightNumber = 'Enter a flight number like UA 123: the airline code, then the number.';

    const tripDay = pacificDateKey(trip.departAt);
    flightDate = dateRaw || tripDay;
    if (!isRealDate(flightDate)) errors.flightDate = 'Choose a flight date.';
    else if (Math.abs(daysBetween(flightDate, tripDay)) > 1) {
      errors.flightDate = 'Flight date must be within a day of the ride.';
    }
    flightNumber = raw || null;
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { flightNumber, flightDate, terminal } };
}

// ---- Contact info and address screening ----
//
// These catch the common cases so notes and places don't end up holding
// data GSB OS must not store. They can't catch everything; the help text
// under each field says what not to include.

// A phone number: 10 or more digits in one run of digits and separators, so
// "650 - 555 - 1234", "+44 20 7946 0958" and "(650)5551234" all count. Text is
// NFKC-normalized first, so full-width digits count too (audit RS-06). Dates
// ("11/14/2026") and flight numbers have fewer digits.
const DIGIT_RUN = /[+(]?\d[\d\s().\-–—]*\d/g;
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
// Payment apps by name (also "ven mo"), $cashtags and @handles (Venmo).
const PAYMENT = /\b(?:ven\s?mo|zelle|cash\s?app|pay\s?pal)\b|\$[a-z][\w-]{2,}|(?:^|[\s(])@[a-z0-9][\w-]{2,}/i;

/** @param {string} text */
function hasPhoneNumber(text) {
  return (text.match(DIGIT_RUN) ?? []).some((run) => run.replace(/\D/g, '').length >= 10);
}
const SUFFIXES = ['st', 'street', 'ave', 'avenue', 'rd', 'road', 'blvd', 'boulevard', 'dr', 'drive', 'ln', 'lane', 'way', 'ct', 'court', 'pl', 'place', 'cir', 'circle'];
// Either a capitalized street name ("42 Campus Drive", "655 Knight Way") or
// any street name with the suffix ending the phrase ("123 main st, 2nd floor").
// Ordinary phrases with a number and a word like "way" ("2 friends way out")
// match neither.
const STREET_NAMED = new RegExp(
  `\\b\\d{1,5}\\s+(?:[A-Z0-9][\\w.'-]*\\s+){1,3}(?:${SUFFIXES.map((x) => `[${x[0]}${x[0].toUpperCase()}]${x.slice(1)}`).join('|')})\\b`,
);
const STREET_ENDING = new RegExp(`\\b\\d{1,5}\\s+(?:[a-z0-9.'-]+\\s+){1,3}(?:${SUFFIXES.join('|')})\\.?(?=\\s*(?:$|[,;.)]))`, 'i');

/**
 * @param {string} text
 */
export function looksLikeStreetAddress(text) {
  return STREET_NAMED.test(text) || STREET_ENDING.test(text);
}

/**
 * Why free text can't be saved, or null if it's fine.
 * @param {string} raw
 * @returns {string | null}
 */
export function contactInfoProblem(raw) {
  const text = raw.normalize('NFKC');
  if (hasPhoneNumber(text)) return "Remove the phone number. Riders contact each other by Stanford email.";
  if (EMAIL.test(text)) return 'Remove the email address. Riders already see each other’s Stanford email.';
  if (PAYMENT.test(text)) return 'Remove payment details. Settle the fare among yourselves, outside GSB OS.';
  if (looksLikeStreetAddress(text)) return 'Remove the street address. Use a general area, like "GSB campus".';
  return null;
}

// ---- Small parsers ----

/** @param {unknown} v */
function cleanText(v) {
  return typeof v === 'string' ? v.trim().replace(/[ \t]+/g, ' ') : '';
}

/**
 * null when empty, undefined when invalid.
 * @param {unknown} v
 * @returns {number | null | undefined}
 */
function optionalInteger(v) {
  if (v === undefined || v === null || v === '') return null;
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\s*-?\d+\s*$/.test(v) ? Number(v) : NaN;
  return Number.isInteger(n) ? n : undefined;
}

/**
 * null when empty, undefined when not one of `choices`.
 * @template {string} C
 * @param {unknown} v
 * @param {readonly C[]} choices
 * @returns {C | null | undefined}
 */
function optionalChoice(v, choices) {
  if (v === undefined || v === null || v === '') return null;
  return choices.includes(/** @type {C} */ (v)) ? /** @type {C} */ (v) : undefined;
}

/**
 * Dollars ("80", "$80", "80.50") to cents. null when empty, undefined when
 * invalid, zero or over the limit.
 * @param {unknown} v
 * @returns {number | null | undefined}
 */
function parseFare(v) {
  if (v === undefined || v === null || v === '') return null;
  let cents;
  if (typeof v === 'number') cents = Math.round(v * 100);
  else if (typeof v === 'string') {
    const m = /^\s*\$?\s*(\d{1,5})(?:\.(\d{1,2}))?\s*$/.exec(v);
    if (!m) return undefined;
    cents = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
  } else return undefined;
  if (!Number.isFinite(cents) || cents <= 0 || cents > LIMITS.fareMaxCents) return undefined;
  return cents;
}

/** @param {string} s 'YYYY-MM-DD' */
function isRealDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
}

/** @param {string} a @param {string} b */
function daysBetween(a, b) {
  return Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / (24 * 60 * 60 * 1000));
}
