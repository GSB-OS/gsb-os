# gsb-os
An all-in-one platform for Stanford MBA students to connect, discover courses and events, share announcements, buy and sell, and coordinate rides throughout their MBA journey.

## Project docs

- [`docs/project-brief.md`](docs/project-brief.md): current plan: scope, Week 8 goal, owners, team process
- [`docs/team-strategy-original.md`](docs/team-strategy-original.md): original team strategy doc (tech rules, workflow, definition of done, risks)
- [`design-system/README.md`](design-system/README.md): design system: brand, logos, voice, colors, type, components
- [`CLAUDE.md`](CLAUDE.md): context and rules for AI coding agents

## See it running

**Live site.** There is no deployed version yet. The shared app, login and
Vercel project are in progress, and the course evaluation data must stay behind
Stanford login, so nothing is public.

**Academics prototype (local).** Once PR #9 is merged:

```bash
cd prototype
npm install
npm run dev          # opens on http://localhost:3000
```

**Tests.** Module logic has unit tests that run with Node's built-in test
runner, for example `node --test 'tests/rideshare/*.test.js'` (PR #7) and
`npm test` inside `prototype/`.

## Run your own copy (once the foundation lands)

1. Create a Neon Postgres database and put its URL in `.env.local` as
   `DATABASE_URL`. Never commit `.env.local`.
2. Install gitleaks so the pre-commit hook can block secrets.
3. `npm install`, run the migrations and the seed script, then `npm run dev`.

The exact commands will be filled in when the foundation PR is merged.

## Checkpoint 1

- [`PROGRESS.md`](PROGRESS.md): what we built, changes from the proposal, blockers and next steps
- [`TECHNICAL.md`](TECHNICAL.md): main pieces, tools, stored data, secrets and open questions
