// npm run events:load-shared -- <file.json>: saves shared events (CareerHub,
// MBA blasts) from a JSON file, the same way /events/shared does. Uses
// DATABASE_URL from .env.local if it's set, otherwise the local PGlite
// database in .data/. Keep the files in data/events/shared/: git ignores it,
// because they come from login-only sources.
import fs from 'node:fs';
import { closeDb, getDb } from '../lib/events/foundation.ts';
import { parseSharedEvents, saveSharedEvents } from '../lib/events/shared-events.ts';

const file = process.argv[2];
if (!file) {
  console.error('Usage: npm run events:load-shared -- data/events/shared/<file>.json');
  process.exit(1);
}
const parsed = parseSharedEvents(fs.readFileSync(file, 'utf8'));
if (!parsed.ok) {
  console.error(`Nothing saved. ${parsed.errors.length} problem(s):`);
  for (const e of parsed.errors) console.error(`- ${e}`);
  process.exit(1);
}
const db = await getDb();
try {
  console.log(`Saving ${parsed.events.length} events into ${db.kind === 'pg' ? 'DATABASE_URL' : 'local PGlite in .data/'}…`);
  const { added, updated } = await saveSharedEvents(db, parsed.events, { now: new Date() });
  console.log(`${added} added, ${updated} updated.`);
} finally {
  await closeDb();
}
