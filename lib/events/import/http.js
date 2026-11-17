// A polite HTTP client for the Events importer.
//
// - Identifies as "GSB-OS-student-project" on every request.
// - Reads each site's robots.txt first and refuses any URL it disallows for
//   that agent. A robots.txt that can't be read because the server fails
//   (5xx, timeout) counts as "disallow everything", as RFC 9309 asks; a
//   missing one (404) allows everything.
// - One request at a time per site, at least the site's Crawl-delay apart
//   (or our own minimum for that site, whichever is longer).
// - Retries gently: up to 3 attempts on network errors, timeouts, 429 and
//   5xx, waiting 5 s, then 15 s (or the server's Retry-After, up to 60 s).
// - Never logged in: no cookies, no credentials, no auth headers.
// - Hard caps (limits.js): a timeout per request, a largest response size,
//   a request count per site and a time budget for the whole run. Reaching
//   one throws ImportLimitError, which is never retried.
//
// `fetch` and `sleep` are injectable so tests never touch the network or wait.

import { crawlDelay, isAllowed, parseRobots } from './robots.js';
import { IMPORT_LIMITS, ImportLimitError } from './limits.js';

export const USER_AGENT = 'GSB-OS-student-project';

export class RobotsDisallowedError extends Error {
  /** @param {string} url */
  constructor(url) {
    super(`robots.txt disallows ${url} for ${USER_AGENT}`);
    this.name = 'RobotsDisallowedError';
    this.url = url;
  }
}

export class HttpError extends Error {
  /** @param {string} url @param {number} status */
  constructor(url, status) {
    super(`HTTP ${status} from ${url}`);
    this.name = 'HttpError';
    this.url = url;
    this.status = status;
  }
}

/** @param {number} ms */
const realSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * @typedef {{
 *   fetch?: typeof globalThis.fetch,
 *   sleep?: (ms: number) => Promise<void>,
 *   clock?: () => number,
 *   minDelaySeconds?: Record<string, number>,
 *   maxAttempts?: number,
 *   retryDelaysMs?: number[],
 *   timeoutMs?: number,
 *   maxResponseBytes?: number,
 *   maxRequestsPerHost?: number,
 *   budgetMs?: number,
 * }} ClientOptions
 */

export class PoliteClient {
  /** @param {ClientOptions} [options] */
  constructor({
    fetch = globalThis.fetch,
    sleep = realSleep,
    clock = Date.now,
    minDelaySeconds = {},
    maxAttempts = 3,
    retryDelaysMs = [5000, 15000],
    timeoutMs = IMPORT_LIMITS.requestTimeoutMs,
    maxResponseBytes = IMPORT_LIMITS.maxResponseBytes,
    maxRequestsPerHost = IMPORT_LIMITS.maxRequestsPerHost,
    budgetMs = IMPORT_LIMITS.runBudgetMs,
  } = {}) {
    this.fetchImpl = fetch;
    this.sleep = sleep;
    this.clock = clock;
    this.minDelaySeconds = minDelaySeconds;
    this.maxAttempts = maxAttempts;
    this.retryDelaysMs = retryDelaysMs;
    this.timeoutMs = timeoutMs;
    this.maxResponseBytes = maxResponseBytes;
    this.maxRequestsPerHost = maxRequestsPerHost;
    /** No request starts after this (ms, on `clock`). */
    this.deadline = clock() + budgetMs;
    /** @type {Map<string, Promise<import('./robots.js').RobotsGroup[]>>} */
    this.robotsByHost = new Map();
    /** @type {Map<string, Promise<unknown>>} queue per host */
    this.queues = new Map();
    /** @type {Map<string, number>} */
    this.lastRequestAt = new Map();
    /** Requests actually sent, per host (for the summary). */
    /** @type {Map<string, number>} */
    this.requestCount = new Map();
  }

  /**
   * robots.txt rules for a URL's site, fetched once per run.
   * @param {string} url
   */
  robotsFor(url) {
    const { host, origin } = new URL(url);
    let robots = this.robotsByHost.get(host);
    if (!robots) {
      robots = this.queued(host, async () => {
        const text = await this.send(`${origin}/robots.txt`, 'text/plain', host, 0, async (res) => {
          if (res.status >= 400 && res.status < 500) return '';
          if (!res.ok) return 'User-agent: *\nDisallow: /';
          return readCapped(res, this.maxResponseBytes, `${origin}/robots.txt`);
        });
        return parseRobots(text);
      }).catch(() => parseRobots('User-agent: *\nDisallow: /'));
      this.robotsByHost.set(host, robots);
    }
    return robots;
  }

  /** @param {string} url */
  async isAllowed(url) {
    const u = new URL(url);
    return isAllowed(await this.robotsFor(url), USER_AGENT, `${u.pathname}${u.search}`);
  }

  /**
   * Seconds between requests to the URL's site.
   * @param {string} url
   */
  async delaySeconds(url) {
    const { host } = new URL(url);
    return Math.max(this.minDelaySeconds[host] ?? 1, crawlDelay(await this.robotsFor(url), USER_AGENT) ?? 0);
  }

  /**
   * GET a URL as text, if robots.txt allows it.
   * @param {string} url
   * @param {{ accept?: string }} [options]
   * @returns {Promise<string>}
   */
  async getText(url, { accept = 'text/html' } = {}) {
    if (!(await this.isAllowed(url))) throw new RobotsDisallowedError(url);
    const delay = await this.delaySeconds(url);
    const { host } = new URL(url);
    return this.queued(host, async () => {
      for (let attempt = 1; ; attempt++) {
        let retryAfterMs = null;
        try {
          const res = await this.send(url, accept, host, delay, async (r) =>
            r.ok
              ? { ok: true, text: await readCapped(r, this.maxResponseBytes, url) }
              : { ok: false, status: r.status, retryAfter: r.headers.get('retry-after') },
          );
          if (res.ok) return res.text;
          if (res.status !== 429 && res.status < 500) throw new HttpError(url, res.status);
          retryAfterMs = parseRetryAfter(res.retryAfter, this.clock());
          if (attempt >= this.maxAttempts) throw new HttpError(url, res.status);
        } catch (e) {
          if (e instanceof ImportLimitError) throw e;
          if (e instanceof HttpError && (e.status < 500 && e.status !== 429)) throw e;
          if (attempt >= this.maxAttempts) throw e;
        }
        const backoff = this.retryDelaysMs[Math.min(attempt - 1, this.retryDelaysMs.length - 1)];
        await this.sleep(Math.min(Math.max(backoff, retryAfterMs ?? 0), 60000));
      }
    });
  }

  /**
   * @param {string} url
   * @param {{ accept?: string }} [options]
   */
  async getJson(url, options) {
    return JSON.parse(await this.getText(url, { accept: 'application/json', ...options }));
  }

  /**
   * Runs `fn` after every earlier request to the same host has finished.
   * @template T
   * @param {string} host
   * @param {() => Promise<T>} fn
   * @returns {Promise<T>}
   */
  queued(host, fn) {
    const before = this.queues.get(host) ?? Promise.resolve();
    const run = before.catch(() => {}).then(fn);
    this.queues.set(host, run.catch(() => {}));
    return run;
  }

  /**
   * One request, waiting first so it's at least `delaySeconds` after the
   * previous request to this host. `read` turns the response into a value
   * while the timeout is still running, so the timeout covers the whole body
   * and a server that stalls mid-response can't hold the run past Vercel's
   * limit.
   * @template T
   * @param {string} url
   * @param {string} accept
   * @param {string} host
   * @param {number} delaySeconds
   * @param {(res: Response) => Promise<T>} read
   * @returns {Promise<T>}
   */
  async send(url, accept, host, delaySeconds, read) {
    if ((this.requestCount.get(host) ?? 0) >= this.maxRequestsPerHost) {
      throw new ImportLimitError(`Stopped at ${this.maxRequestsPerHost} requests to ${host} this run`);
    }
    const last = this.lastRequestAt.get(host);
    const wait = last === undefined ? 0 : last + delaySeconds * 1000 - this.clock();
    if (this.clock() + Math.max(wait, 0) > this.deadline) {
      throw new ImportLimitError(`Stopped before ${url}: the run is out of time`);
    }
    if (wait > 0) await this.sleep(wait);
    this.lastRequestAt.set(host, this.clock());
    this.requestCount.set(host, (this.requestCount.get(host) ?? 0) + 1);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await this.fetchImpl(url, {
        headers: { 'User-Agent': USER_AGENT, Accept: accept },
        credentials: 'omit',
        redirect: 'follow',
        cache: 'no-store',
        signal: controller.signal,
      });
      return await read(res);
    } finally {
      clearTimeout(timer);
      // The delay counts from when the response came back, not when it was sent.
      this.lastRequestAt.set(host, this.clock());
    }
  }
}

/**
 * A response body as text, refusing one larger than `max` bytes (by its
 * Content-Length, or while reading it).
 * @param {Response} res
 * @param {number} max
 * @param {string} url
 */
export async function readCapped(res, max, url) {
  const tooBig = () => new ImportLimitError(`Response from ${url} is larger than ${max} bytes`);
  const declared = Number(res.headers.get('content-length'));
  if (declared > max) {
    await res.body?.cancel();
    throw tooBig();
  }
  if (!res.body) return '';
  const reader = res.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      throw tooBig();
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

/**
 * Retry-After as milliseconds from now: seconds or an HTTP date.
 * @param {string | null} value
 * @param {number} nowMs
 */
export function parseRetryAfter(value, nowMs) {
  if (!value) return null;
  if (/^\d+$/.test(value.trim())) return Number(value.trim()) * 1000;
  const at = Date.parse(value);
  return Number.isNaN(at) ? null : Math.max(0, at - nowMs);
}
