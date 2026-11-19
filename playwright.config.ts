// End-to-end accessibility tests (npm run test:e2e). `npm test` stays the
// node unit tests and doesn't start a browser.
//
// The app runs with `next dev` on port 3508 against the local PGlite
// database in .data/, never a Neon database: DATABASE_URL is set to an empty
// string, which wins over any value in .env.local and makes lib/db/db.ts pick
// PGlite. db:migrate, db:seed and academics:load run first, so the seeded
// test users exist and sign in with SEED_USER_PASSWORD from .env.local, and
// the Academics pages have their course data. SEED_ALLOWED=1 lets db:seed
// run, which is safe because the database is always that local one. (`next
// start` can't be used here because lib/db/db.ts refuses PGlite in
// production mode.)

import fs from 'node:fs';
import { defineConfig, devices } from '@playwright/test';
import { OUTBOX_DIR } from './tests/e2e/outbox.ts';

if (fs.existsSync('.env.local')) process.loadEnvFile('.env.local');

// E2E_PORT lets two worktrees run the tests at once.
const PORT = Number(process.env.E2E_PORT) || 3508;

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: '**/*.{spec,setup}.ts',
  // next dev compiles each page on its first visit, which can take a while.
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'setup', testMatch: /auth\.setup\.ts/ },
    {
      name: 'desktop',
      testMatch: /\.spec\.ts/,
      dependencies: ['setup'],
      use: { ...devices['Desktop Chrome'], colorScheme: 'light' },
    },
    {
      name: 'dark',
      testMatch: /\.spec\.ts/,
      dependencies: ['setup'],
      use: { ...devices['Desktop Chrome'], colorScheme: 'dark' },
    },
    {
      name: 'phone',
      testMatch: /\.spec\.ts/,
      dependencies: ['setup'],
      use: { ...devices['Desktop Chrome'], viewport: { width: 375, height: 812 }, colorScheme: 'light' },
    },
  ],
  webServer: {
    command: `npm run db:migrate && npm run db:seed && npm run academics:load && npx next dev -H 127.0.0.1 -p ${PORT}`,
    url: `http://127.0.0.1:${PORT}/sign-in`,
    // Sign-up emails (#42): no Resend key, so lib/auth/mailer.ts logs each
    // link and also saves the email in MAIL_DEV_OUTBOX for sign-up.spec.ts to
    // open. The mailer ignores MAIL_DEV_OUTBOX in production and on Vercel.
    env: {
      DATABASE_URL: '',
      SEED_ALLOWED: '1',
      NEXT_TELEMETRY_DISABLED: '1',
      APP_URL: `http://127.0.0.1:${PORT}`,
      RESEND_API_KEY: '',
      MAIL_FROM: '',
      MAIL_DEV_OUTBOX: OUTBOX_DIR,
    },
    reuseExistingServer: false,
    timeout: 300_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
});
