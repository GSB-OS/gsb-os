/** @type {import('next').NextConfig} */
export default {
  // PGlite (the local dev database) loads WebAssembly and data files from its
  // own package folder, so it has to run as a plain Node module, not bundled.
  serverExternalPackages: ['@electric-sql/pglite'],
};
