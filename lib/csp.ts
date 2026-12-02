// The Content-Security-Policy that proxy.ts sends with every page (security
// audit SA-13). Follows the nonce recipe in the Next.js CSP guide: proxy.ts
// makes a fresh nonce per request, and Next.js reads it from the request's
// Content-Security-Policy header and adds it to its own scripts and styles.
// The other security headers are static, so they live in next.config.mjs.

/** A fresh, unguessable nonce for one request (16 random bytes, base64). */
export function newNonce(): string {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64');
}

type Options = {
  /** next dev needs eval for React's error overlay and inline styles for its own UI. */
  dev: boolean;
  /** Only ask the browser to upgrade http requests when the page itself came over https. */
  https: boolean;
};

export function contentSecurityPolicy(nonce: string, { dev, https }: Options): string {
  const directives = [
    "default-src 'self'",
    // 'strict-dynamic' lets the nonced Next.js scripts load their own chunks.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    // <style> and <link> need the nonce or this origin. The style="" attributes
    // React writes for widths and positions (Academics planner) can't carry a
    // nonce, so they're allowed on their own.
    dev ? "style-src 'self' 'unsafe-inline'" : `style-src 'self' 'nonce-${nonce}'`,
    "style-src-attr 'unsafe-inline'",
    // blob: is the photo preview in the listing form. Listing photos move to
    // Vercel Blob's public store later.
    "img-src 'self' blob: data: https://*.public.blob.vercel-storage.com",
    // next/font serves the Source Sans and Source Code Pro files from this origin.
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  if (https) directives.push('upgrade-insecure-requests');
  return directives.join('; ');
}
