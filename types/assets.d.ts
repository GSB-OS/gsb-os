// Types for static image imports (`import logo from './logo.svg'`).
//
// Next.js declares these in next-env.d.ts, but that file is gitignored and
// only exists after `next dev` or `next build` has run, so on a fresh clone
// `npx tsc --noEmit` failed on the header's logo import. This matches what
// Next's image loader returns for an SVG; when next-env.d.ts is there too,
// the two declarations merge. (From Events PR #28.)

declare module '*.svg' {
  const content: import('next/image').StaticImageData;
  export default content;
}
