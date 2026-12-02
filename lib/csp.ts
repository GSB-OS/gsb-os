// The Content-Security-Policy that proxy.ts sends with every page (security
// audit SA-13). Follows the nonce recipe in the Next.js CSP guide: proxy.ts
// makes a fresh nonce per request, and Next.js reads it from the request's
// Content-Security-Policy header and adds it to its own scripts and styles.
// The other security headers are static, so they live in next.config.mjs.

/** A fresh, unguessable nonce for one request (16 random bytes, base64). */
export function newNonce(): string {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64');
}

/**
 * Our Vercel Blob store's public origin, e.g. https://abc123.public.blob.vercel-storage.com,
 * or null when there's no store (local development keeps photos on disk).
 *
 * @vercel/blob builds photo URLs from the store id in BLOB_READ_WRITE_TOKEN
 * (vercel_blob_rw_<storeId>_<secret>), so this reads it the same way. Only the
 * store id is kept, and it's in every photo URL anyway.
 */
export function blobStoreOrigin(token: string | undefined): string | null {
  const storeId = token?.split('_')[3] ?? '';
  return /^[a-z0-9]{1,64}$/i.test(storeId) ? `https://${storeId.toLowerCase()}.public.blob.vercel-storage.com` : null;
}

type Options = {
  /** next dev needs eval for React's error overlay and inline styles for its own UI. */
  dev: boolean;
  /** Only ask the browser to upgrade http requests when the page itself came over https. */
  https: boolean;
  /** blobStoreOrigin(): the one Blob store images may load from. Null allows none. */
  blobOrigin?: string | null;
};

export function contentSecurityPolicy(nonce: string, { dev, https, blobOrigin = null }: Options): string {
  const directives = [
    "default-src 'self'",
    // 'strict-dynamic' lets the nonced Next.js scripts load their own chunks.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    // <style> and <link> need the nonce or this origin. The style="" attributes
    // React writes for widths and positions (Academics planner) can't carry a
    // nonce, so they're allowed on their own.
    dev ? "style-src 'self' 'unsafe-inline'" : `style-src 'self' 'nonce-${nonce}'`,
    "style-src-attr 'unsafe-inline'",
    // Images (and CSS url()) load only from this site and our own Blob store,
    // never any other host (SA-40): an image URL is the easiest way to send
    // data to someone else's server. Not *.public.blob.vercel-storage.com,
    // which would let in every other Vercel customer's store too. blob: is the
    // photo preview in the listing form and data: is inline images; neither
    // leaves the browser.
    `img-src 'self' blob: data:${blobOrigin ? ` ${blobOrigin}` : ''}`,
    // next/font serves the Source Sans and Source Code Pro files from this origin.
    "font-src 'self'",
    // fetch(), XHR, WebSockets and sendBeacon: this site only (SA-40).
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  if (https) directives.push('upgrade-insecure-requests');
  return directives.join('; ');
}
