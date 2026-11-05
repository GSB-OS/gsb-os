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

## Stack

- Next.js, deployed on Vercel
- Postgres on Neon: three projects (dev, preview, prod); every teammate has
  their own dev database in `.env.local`
- Auth copied from A10: email + password, Stanford addresses only
  (`@stanford.edu`, `@gsb.stanford.edu`), password screening with zxcvbn +
  Pwned Passwords, sensitive fields encrypted at rest
- Roles: `student`, `group_leader`, `admin`
- Images (listing photos, event banners) go to Vercel Blob, never the database
- gitleaks pre-commit and pre-push hooks on every clone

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
