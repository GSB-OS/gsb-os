// npm run keys:generate -- <production|preview>
//
// Makes a new ENCRYPTION_MASTER_KEY and EMAIL_INDEX_KEY for one Vercel
// environment and writes them to .data/keys-<environment>.env (gitignored).
// The keys are never printed. Then:
//
//   1. Vercel → Project → Settings → Environment Variables: paste or import
//      that file, tick only that environment, and mark both as Sensitive.
//   2. Save a copy in the team's password manager. Losing the master key
//      means losing every student's encrypted data in that environment.
//   3. Delete the file.
//
// Local development doesn't need keys: it uses fixed dev keys (lib/crypto/keys.ts).
import fs from 'node:fs';
import path from 'node:path';
import { generateKey } from '../lib/crypto/keys.ts';

const ENVIRONMENTS = ['production', 'preview'];
const env = process.argv[2];
if (!env || !ENVIRONMENTS.includes(env)) {
  console.error(`Say which Vercel environment the keys are for: npm run keys:generate -- ${ENVIRONMENTS.join(' | ')}`);
  process.exit(1);
}

const file = path.join(process.cwd(), '.data', `keys-${env}.env`);
if (fs.existsSync(file)) {
  console.error(`.data/keys-${env}.env already exists. Add it to Vercel and delete it, or delete it to make new keys.`);
  process.exit(1);
}

fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(file, `ENCRYPTION_MASTER_KEY=${generateKey()}\nEMAIL_INDEX_KEY=${generateKey()}\n`, { mode: 0o600 });
console.log(`Wrote new ${env} keys to .data/keys-${env}.env (not shown here).`);
console.log(`Next: add them to Vercel's ${env} environment only, save a copy in the team's password manager, then delete the file.`);
