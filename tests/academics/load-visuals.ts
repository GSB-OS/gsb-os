// Compiles components/academics/visuals.tsx with the SWC that ships with Next.js
// and imports it, so plain node tests can render it and call its helpers.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { ComponentType } from 'react';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/** components/academics/visuals.tsx compiled with the SWC that ships with Next.js, then imported. */
export async function loadVisuals() {
  const require = createRequire(import.meta.url);
  const swc = require('next/dist/build/swc');
  await swc.loadBindings?.();
  const file = path.join(ROOT, 'components/academics/visuals.tsx');
  const { code } = await swc.transform(readFileSync(file, 'utf8'), {
    filename: file,
    jsc: { parser: { syntax: 'typescript', tsx: true }, transform: { react: { runtime: 'automatic' } }, target: 'es2022' },
    module: { type: 'es6' },
  });
  const jsxRuntime = pathToFileURL(require.resolve('react/jsx-runtime')).href;
  const source = code.replace(/(["'])react\/jsx-runtime\1/g, JSON.stringify(jsxRuntime));
  return import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`) as Promise<
    Record<string, ComponentType<Record<string, unknown>>>
  >;
}
