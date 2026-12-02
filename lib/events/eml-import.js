// Reads a downloaded email (.eml, Gmail's "Download message") so a student
// can share the event a blast announces without typing it all in. Plain
// code, no AI: the subject becomes the title, the sender's name "Posted by",
// the first event link the link, the start of the text the description. If
// the email has a calendar invite attached, that's used instead
// (ics-import.js). The date and time are a best guess from phrases like
// "Wednesday, Dec 2 | 6:30 to 8:00 PM", and the form always asks the student
// to check them. So is a sign-up deadline ("Sign-ups close Nov 20 at 5pm",
// "RSVP by 12/4"), whose date is then not taken for the event's.
//
// Runs in the browser (and on the server only as a fallback without
// JavaScript), so the email itself is never uploaded. Nothing here is
// trusted: the form shows it for the student to check, and share-event.ts
// checks it again.

import { readInvite } from './ics-import.js';
import { utcToPacific } from './calendar.js';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
/** Link hosts that are never the event's own page. */
const SKIP_LINK = /(^|\.)(google\.com|googleusercontent\.com|gstatic\.com|lists\.stanford\.edu|linkedin\.com|tiny\.cc|stanford\.zoom\.us\/s|instagram\.com|facebook\.com|twitter\.com|x\.com)$/i;
/** Hosts to prefer: RSVP and ticket pages. */
const PREFER_LINK = /(partiful\.com|eventbrite\.com|lu\.ma|luma\.com|forms\.gle|docs\.google\.com\/forms|wetravel\.com|12twenty\.com)/i;

// ---- MIME ----

function splitHead(text) {
  const m = /\r?\n\r?\n/.exec(text);
  return m ? [text.slice(0, m.index), text.slice(m.index + m[0].length)] : [text, ''];
}

/** Header names in lower case → first value, unfolded. */
function parseHeaders(head) {
  /** @type {Record<string, string>} */
  const out = {};
  for (const line of head.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/)) {
    const i = line.indexOf(':');
    if (i <= 0) continue;
    const k = line.slice(0, i).trim().toLowerCase();
    if (!(k in out)) out[k] = line.slice(i + 1).trim();
  }
  return out;
}

const param = (value, name) => {
  const m = new RegExp(`${name}\\s*=\\s*(?:"([^"]*)"|([^;\\s]+))`, 'i').exec(value ?? '');
  return m ? (m[1] ?? m[2]) : '';
};

function bytesFromBase64(s) {
  const clean = s.replace(/[^A-Za-z0-9+/=]/g, '');
  try {
    return Uint8Array.from(atob(clean), (c) => c.charCodeAt(0));
  } catch {
    return new Uint8Array();
  }
}

function bytesFromQuotedPrintable(s) {
  const out = [];
  const src = s.replace(/=\r?\n/g, '');
  for (let i = 0; i < src.length; i++) {
    if (src[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(src.slice(i + 1, i + 3))) {
      out.push(parseInt(src.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      const code = src.charCodeAt(i);
      if (code < 128) out.push(code);
      else for (const b of new TextEncoder().encode(src[i])) out.push(b);
    }
  }
  return Uint8Array.from(out);
}

function decodeBytes(bytes, charset) {
  try {
    return new TextDecoder(charset || 'utf-8').decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}

/** "=?UTF-8?Q?Caf=C3=A9?=" and "=?utf-8?B?...?=" in headers. */
export function decodeHeader(value) {
  return (value ?? '').replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=\s*(?==\?)?/g, (_, charset, enc, text) =>
    decodeBytes(
      enc.toUpperCase() === 'B' ? bytesFromBase64(text) : bytesFromQuotedPrintable(text.replace(/_/g, ' ')),
      charset,
    ),
  );
}

/** Every leaf part of the message: its content type and decoded text. */
function leaves(headers, body, depth = 0) {
  const type = (headers['content-type'] ?? 'text/plain').toLowerCase();
  if (type.startsWith('multipart/') && depth < 8) {
    const boundary = param(headers['content-type'], 'boundary');
    if (!boundary) return [];
    const parts = body.split(`--${boundary}`).slice(1);
    return parts.flatMap((part) => {
      if (part.startsWith('--')) return [];
      const [h, b] = splitHead(part.replace(/^\r?\n/, ''));
      return leaves(parseHeaders(h), b, depth + 1);
    });
  }
  const enc = (headers['content-transfer-encoding'] ?? '').toLowerCase().trim();
  const charset = param(headers['content-type'], 'charset');
  let text = body;
  if (enc === 'base64') text = decodeBytes(bytesFromBase64(body), charset);
  else if (enc === 'quoted-printable') text = decodeBytes(bytesFromQuotedPrintable(body), charset);
  const name = param(headers['content-disposition'], 'filename') || param(headers['content-type'], 'name');
  return [{ type: type.split(';')[0].trim(), name, text }];
}

function htmlToText(html) {
  return html
    .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<a\s[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href, label) => `${label} ${href} `)
    .replace(/<br\s*\/?>|<\/(p|div|li|tr|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&rsquo;|&lsquo;/g, "'")
    .replace(/&ndash;|&mdash;/g, '–')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

// ---- What the email says ----

/** "Rufo Monteiro Mauricio via gsb-blast-all" <x@y> → "Rufo Monteiro Mauricio". Never the address. */
export function senderName(from) {
  const decoded = decodeHeader(from);
  const name = (/^\s*"?([^"<]*?)"?\s*</.exec(decoded)?.[1] ?? '').trim();
  return name.replace(/\s+via\s+.*$/i, '').trim();
}

/** "[blast-27] Re: Fwd: Hot Cocoa Tonight!" → "Hot Cocoa Tonight!" */
export function cleanSubject(subject) {
  let s = decodeHeader(subject).trim();
  for (let i = 0; i < 5; i++) {
    const next = s.replace(/^(\[[^\]]{1,30}\]\s*|(re|fwd?|fw)\s*:\s*)/i, '').replace(/^\[blast\]\s*-\s*/i, '');
    if (next === s) break;
    s = next;
  }
  return s.trim();
}

function pickLink(text) {
  const links = [...text.matchAll(/https:\/\/[^\s<>"')\]]+/g)].map((m) => m[0].replace(/[.,;:!?]+$/, ''));
  const ok = links.filter((l) => {
    try {
      return !SKIP_LINK.test(new URL(l).hostname) || PREFER_LINK.test(l);
    } catch {
      return false;
    }
  });
  return ok.find((l) => PREFER_LINK.test(l)) ?? ok[0] ?? '';
}

/** The message without quoted replies, signatures, list footers, emails or phone numbers. */
function mainText(text) {
  let t = text.replace(/\r\n/g, '\n');
  for (const cut of [/\nOn .{5,120}wrote:\s*\n/, /\n-- ?\n/, /\n_{5,}/, /\nBlast Tax/i, /\nManage Your B/i, /\nYou received this message because/i]) {
    const i = t.search(cut);
    if (i > 0) t = t.slice(0, i);
  }
  return t
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, ' ')
    .replace(/(\+?\d[\d\s().-]{8,}\d)/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n\n')
    .trim();
}

const pad = (n) => String(n).padStart(2, '0');

/**
 * Every date the text mentions ("Dec 2", "12/2", "tomorrow"), in order, with
 * where it is and how long the match is. "Today" and "tomorrow" are the
 * Pacific days the email was sent, whatever the reader's own time zone.
 * @returns {{ index: number, length: number, month: number, day: number, year: number | null }[]}
 */
function findDates(text, sent) {
  const dates = [];
  for (const m of text.matchAll(new RegExp(`\\b${MONTH_RE}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s*(\\d{4}))?`, 'gi'))) {
    dates.push({ index: m.index, length: m[0].length, month: MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1, day: +m[2], year: m[3] ? +m[3] : null });
  }
  for (const m of text.matchAll(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/g)) {
    if (+m[1] >= 1 && +m[1] <= 12) dates.push({ index: m.index, length: m[0].length, month: +m[1], day: +m[2], year: m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : null });
  }
  for (const m of text.matchAll(/\b(today|tonight|tomorrow)\b/gi)) {
    const d = utcToPacific(new Date(sent.getTime() + (m[1].toLowerCase() === 'tomorrow' ? 86400000 : 0)));
    dates.push({ index: m.index, length: m[0].length, month: d.month, day: d.day, year: d.year });
  }
  return dates.sort((a, b) => a.index - b.index);
}

/** The year for a date with none: the sending year, or the next one if the date had already passed. */
function yearFor(d, sent) {
  if (d.year) return d.year;
  const year = utcToPacific(sent).year;
  return new Date(year, d.month - 1, d.day + 1) < sent ? year + 1 : year;
}

/** Phrases that put a sign-up deadline right before its date. */
const DEADLINE_RE = /\b(?:sign[\s-]?ups?\s+(?:close|closes|end|ends|are\s+due|due)|sign\s+up\s+(?:by|before)|register\s+(?:by|before)|registration\s+(?:closes|ends|deadline|is\s+due|due)|rsvp\s+(?:by|before|deadline)|apply\s+by|applications?\s+(?:close|closes|are\s+due|due)|deposits?\s+(?:due|by)|tickets?\s+(?:close|closes)|last\s+day\s+to\s+(?:sign\s+up|register|rsvp|apply|buy)|deadline(?:\s+to\s+(?:sign\s+up|register|rsvp|apply))?)\b/gi;

/** What may stand between a deadline phrase and its date: "is", "on", "Friday,"... */
const DEADLINE_GAP = /^[\s:,(–-]*(?:(?:is|are|on|by|the|before|until|(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?\.?)[\s:,)–-]*){0,3}$/i;

/**
 * A sign-up deadline in the text, as a datetime-local string: the first date
 * right after "sign-ups close", "RSVP by", "deadline:"... with
 * its time if one follows right after, otherwise 11:59 pm. `index` is where
 * that date is, so guessWhen doesn't take it for the event's date.
 * @returns {{ at: string, index: number } | null}
 */
export function guessDeadline(text, sent) {
  const dates = findDates(text, sent);
  for (const m of text.matchAll(DEADLINE_RE)) {
    const from = m.index + m[0].length;
    // Only filler between the phrase and the date ("is", "on", a weekday), so "RSVP by replying... the party is Dec 2" isn't one.
    const d = dates.find((x) => x.index >= from && DEADLINE_GAP.test(text.slice(from, x.index)));
    if (!d || d.day < 1 || d.day > 31) continue;
    const year = yearFor(d, sent);
    if (new Date(Date.UTC(year, d.month - 1, d.day)).getUTCMonth() !== d.month - 1) continue;
    const after = text.slice(d.index + d.length, d.index + d.length + 20);
    const t = /^[\s,]*(?:at|by|@)?\s*(?:(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)|(noon|midnight))/i.exec(after);
    let [h, min] = [23, 59];
    if (t?.[4]) [h, min] = t[4].toLowerCase() === 'noon' ? [12, 0] : [23, 59];
    else if (t && +t[1] >= 1 && +t[1] <= 12 && +(t[2] ?? 0) <= 59) [h, min] = [(+t[1] % 12) + (t[3].toLowerCase().startsWith('p') ? 12 : 0), +(t[2] ?? 0)];
    return { at: `${year}-${pad(d.month)}-${pad(d.day)}T${pad(h)}:${pad(min)}`, index: d.index };
  }
  return null;
}

/**
 * The date and time an email's text most likely gives for its event, as
 * datetime-local strings, or nulls. `skip`: where the sign-up deadline's date
 * is (guessDeadline), so it isn't taken for the event's.
 */
export function guessWhen(text, sent, { skip = null } = {}) {
  const dates = findDates(text, sent).filter((d) => d.index !== skip);
  // Prefer a date on a "When" line, then the first date that has a time near it.
  const whenAt = text.search(/\bwhen\b\s*[:|]/i);
  const ordered = whenAt >= 0 ? [...dates.filter((d) => d.index >= whenAt && d.index < whenAt + 200), ...dates] : dates;
  const TIME = /(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?\s*(?:-|–|—|to|until)\s*(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)|(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)|\bnoon\b/i;
  const hour = (h, ap) => (ap ? (ap.toLowerCase().startsWith('p') ? (h % 12) + 12 : h % 12) : h);
  for (const d of ordered) {
    if (d.day < 1 || d.day > 31) continue;
    const year = yearFor(d, sent);
    const check = new Date(Date.UTC(year, d.month - 1, d.day));
    if (check.getUTCMonth() !== d.month - 1) continue;
    const date = `${year}-${pad(d.month)}-${pad(d.day)}`;
    const t = TIME.exec(text.slice(Math.max(0, d.index - 40), d.index + 140));
    if (!t) continue;
    let sh;
    let sm;
    let eh;
    let em;
    if (t[0].toLowerCase() === 'noon') [sh, sm, eh, em] = [12, 0, 13, 0];
    else if (t[4]) {
      const endAp = t[6];
      eh = hour(+t[4], endAp);
      em = +(t[5] ?? 0);
      // "6:30 to 8:00 PM": the start shares the end's am/pm unless that puts it after the end.
      sh = hour(+t[1], t[3] ?? endAp);
      if (!t[3] && sh > eh) sh = hour(+t[1], 'am');
      sm = +(t[2] ?? 0);
    } else {
      sh = hour(+t[7], t[9]);
      sm = +(t[8] ?? 0);
      eh = sh + 1;
      em = sm;
    }
    if (sh > 23 || eh > 24 || sm > 59 || em > 59) continue;
    const end = eh * 60 + em > sh * 60 + sm ? `${date}T${pad(Math.min(eh, 23))}:${pad(eh === 24 ? 59 : em)}` : `${date}T${pad(Math.min(sh + 1, 23))}:${pad(sm)}`;
    return { startsAt: `${date}T${pad(sh)}:${pad(sm)}`, endsAt: end, dateOnly: null };
  }
  const first = ordered[0];
  if (first) {
    const year = yearFor(first, sent);
    return { startsAt: null, endsAt: null, dateOnly: `${year}-${pad(first.month)}-${pad(first.day)}` };
  }
  return { startsAt: null, endsAt: null, dateOnly: null };
}

/**
 * @param {string} raw the .eml file's text
 * @param {{ now: Date }} options
 */
export function readEmail(raw, { now }) {
  if (typeof raw !== 'string' || !/^(from|subject|received|return-path|mime-version|delivered-to|date|message-id|x-[\w-]+)\s*:/im.test(raw.slice(0, 5000))) {
    return { ok: false, error: "That doesn't look like a downloaded email (.eml)." };
  }
  const [head, body] = splitHead(raw);
  const headers = parseHeaders(head);
  const parts = leaves(headers, body);
  const sent = new Date(headers.date ?? '');
  const sentAt = Number.isNaN(sent.getTime()) ? now : sent;
  const isBlast = /gsb-blast/i.test(`${headers['list-id'] ?? ''} ${headers.from ?? ''} ${headers.to ?? ''}`) || /\[blast/i.test(headers.subject ?? '');

  const calendar = parts.find((p) => p.type === 'text/calendar' || /\.ics$/i.test(p.name));
  const plain = parts.find((p) => p.type === 'text/plain' && !p.name)?.text;
  const html = parts.find((p) => p.type === 'text/html' && !p.name)?.text;
  const fullText = plain ?? (html ? htmlToText(html) : '');
  const text = mainText(fullText);
  const poster = senderName(headers.from ?? '');
  const subjectAndText = `${cleanSubject(headers.subject ?? '')}\n${text}`;
  const deadline = guessDeadline(subjectAndText, sentAt);
  const deadlineWarning = deadline
    ? [`We found a sign-up deadline (${deadline.at.replace('T', ' ')}) and put it in “Sign-ups close”. Check it before you share.`]
    : [];
  const base = {
    ok: true,
    source: isBlast ? 'blast' : 'other',
    title: cleanSubject(headers.subject ?? '').slice(0, 120),
    postedBy: poster.slice(0, 120),
    url: pickLink(fullText),
    description: text.slice(0, 600).trim(),
    location: (/\bwhere\s*[:|]\s*([^\n]{2,200})/i.exec(text)?.[1] ?? '').replace(/\s+/g, ' ').trim().slice(0, 200),
    signupDeadline: deadline?.at ?? null,
  };

  if (calendar) {
    const invite = readInvite(calendar.text, { now });
    if (invite.ok && !invite.cancelled) {
      return {
        ...base,
        title: invite.title || base.title,
        postedBy: base.postedBy || invite.organizer,
        url: invite.url || base.url,
        description: invite.description || base.description,
        location: invite.location || base.location,
        uid: invite.uid,
        occurrences: invite.occurrences,
        guessed: false,
        warnings: [...invite.warnings, ...deadlineWarning],
      };
    }
  }
  const when = guessWhen(subjectAndText, sentAt, { skip: deadline?.index ?? null });
  const warnings = [];
  if (when.startsAt) warnings.push('We read the date and time from the email’s text. Check them before you share.');
  else if (when.dateOnly) warnings.push(`We found a date (${when.dateOnly}) but not a time. Enter the start and end times.`);
  else warnings.push('We couldn’t find the date in this email. Enter the start and end times.');
  return { ...base, uid: null, occurrences: null, startsAt: when.startsAt, endsAt: when.endsAt, dateOnly: when.dateOnly, guessed: true, warnings: [...warnings, ...deadlineWarning] };
}
