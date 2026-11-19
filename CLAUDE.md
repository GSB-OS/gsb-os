# CLAUDE.md

Context for AI coding agents (Claude Code and others) working in this repo.

## What this project is

**gsb-os** is a website for Stanford MBA students that replaces the scattered
Slack channels, Google Docs and group emails of the two-year program. Students
log in with a Stanford email and get a home dashboard plus five modules:
**Announcements, Academics, Events, Marketplace, Rideshare.**

Built by a team of five students for a class project; each person owns one
module end to end.

Read before doing anything substantial:

- [`docs/project-brief.md`](docs/project-brief.md): **current plan, source of
  truth.** Scope, Week 8 goal, owners, how the team works.
- [`docs/team-strategy-original.md`](docs/team-strategy-original.md): the
  longer original strategy doc. Still the reference for tech rules, workflow,
  definition of done and risks, but superseded by the brief where they
  conflict.
- `docs/modules/<module>.md`: each module's plan (scope, tables, pages,
  phases). Read the one for the module you're working on.

## Stack

- Next.js 16, deployed on Vercel at https://gsb-os-one.vercel.app.
  `vercel-build` runs migrations before the build. Previews currently deploy
  only for commits by the Vercel project owner; others show "Deployment was
  blocked".
- Postgres on Neon: three projects (dev, preview, prod); every teammate has
  their own dev database in `.env.local`. Locally, PGlite in `.data/` works
  with no setup.
- Auth copied from A10: email + password, Stanford addresses only
  (`@stanford.edu`, `@gsb.stanford.edu`), password screening with zxcvbn +
  Pwned Passwords. Sign-up proves the student owns the address (issue #42):
  the account starts unverified, and a single-use 30-minute link emailed
  through Resend (`lib/auth/mailer.ts`, `lib/auth/verification.ts`) plus the
  student's password verifies it and starts the first session. Sign-up always
  answers "Check your Stanford email" (#50). Locally, with no
  `RESEND_API_KEY`, the link is printed in the `npm run dev` console.
- Each student's email and name are encrypted with their own key
  (`lib/crypto`, `docs/encryption-and-neon.md`). Look users up by
  `email_hash`, and read names and emails through `getUserNames` and
  `getContactEmails` in `lib/db/directory.ts`. Never query `users.email` or
  `users.name` directly: those columns are empty.
- Roles: `student`, `group_leader`, `admin`. `group_leaders` says which groups
  a leader leads.
- Deleting an account goes through `lib/auth/delete-account.ts`. A module with
  student data adds its deletion step there.
- Images (listing photos, event banners) go to Vercel Blob, never the database
- Security headers and a nonce-based CSP are set in `proxy.ts` and
  `next.config.mjs`. Don't add inline scripts.
- gitleaks pre-commit and pre-push hooks on every clone (installed by
  `npm install`), plus a gitleaks and `npm audit` job in GitHub Actions

## Design system (read before building any page)

Everything visual and every piece of UI copy follows
[`design-system/README.md`](design-system/README.md): brand rules, logos,
voice and writing style, color, type, layout and components.

- Use tokens only (`var(--ink)`, `var(--space-4)`, ...) from
  `design-system/tokens.css`. Never type hex colors or one-off sizes in module
  code. If a token is missing, propose it to the group.
- Build UI from the `gso-` classes in `design-system/components.css`; read the
  matching `design-system/components/<Name>.md` first. Don't restyle a `gso-`
  class inside a module.
- Copy follows [`design-system/voice-and-writing.md`](design-system/voice-and-writing.md):
  sentence case, plain words, buttons say exactly what they do, errors say how to
  fix it, no exclamation marks or emoji, the "Words we use" table and the formats
  table (Autumn 2026, STRAMGT 209, Thu, Nov 12 · 6:00 pm, $40).
- Logos: use only the official files in `design-system/logos/`, exactly as
  supplied, following the Logos rules in the README. Never redraw, recolor or
  approximate a Stanford or GSB mark, and never use the seal or vintage marks.
- Changes to `design-system/` are shared changes: announce them in the group
  chat first, like `lib/types.ts`.

## Module ownership

| Module | Owner | Notes |
|---|---|---|
| Foundation, Home dashboard, Announcements | Yerbatyr | Owns `lib/types.ts`, migrations, seed script, deploys |
| Academics | Bruno | Courses, reviews (1–5, one per student per course), professors, bidding tips |
| Marketplace | Arjun | Listings, photos, mark sold, contact via Stanford email |
| Rideshare | Wakaba | Post/join rides, my rides, driver closes ride |
| Events and Calendar | Alejandro | Leader-created events, month/week views, capacity + waitlist |

When working on a module, stay inside that module's tables, pages and tests.
Don't edit another person's module without being asked.

## Hard rules for agents

1. **Never store sensitive data.** No grades, GPA, transcript data, bid
   results, financial data, home addresses or phone numbers. Contact between
   students is by Stanford email only. Reject or flag any change that adds such
   a field.
2. **Shared files need a human first.** `lib/types.ts` and the migrations
   folder are shared. If a task needs to change them, **stop and tell the
   user** so they can announce it in the group chat. Don't make the change on
   your own.
3. **Never touch secrets.** Don't write connection strings, API keys or
   encryption keys into code, commits, PRs or chat. Use `.env.local`
   (gitignored). Never disable gitleaks.
4. **Never push to `main`.** Work on the owner's feature branch, branch from
   `main` (never from a teammate's branch), keep PRs small.
5. **Deleting an account** must delete the student's listings, reviews,
   sign-ups and rides.
6. **Stay in v1 scope.** If an idea isn't in the scope table, suggest it for
   the v2 list instead of building it.

## Done means

- PR merged and the feature works on the **preview deployment**, not just
  locally.
- Module tests pass (`npm test`); empty states handled; errors show a friendly
  message, not a stack trace; a screenshot is in the PR description.
- Pages use the design system and look right at phone width and in dark mode.
