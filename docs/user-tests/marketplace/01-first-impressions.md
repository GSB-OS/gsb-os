# User feedback: Marketplace first impressions

> Informal feedback, not a scripted task test. Write what the tester said and
> what we decided. Each change we make links its PR under "What we changed".

| | |
|---|---|
| Date | 2026-11-18 |
| Tester | Roommate of a team member (not on our team) |
| Run by | Arjun |
| Setup | Live site, https://gsb-os-one.vercel.app, Marketplace section |
| Format | Walkthrough of the Marketplace pages, then open comments |

## What the tester asked for

1. **More photos per listing.** They wanted to add more photos to a listing
   than the form allows.
2. **Price history on a listing.** They suggested showing how a listing's
   price has changed over time.

## How it works today

- **Photos:** up to 5 per listing; the first is the cover. The limit is in the
  Marketplace plan (`docs/modules/marketplace.md`, "Decisions"), the form
  (`LIMITS.photosMax` in `lib/marketplace/validation.js`) and the database
  (`listing_photos.position` between 0 and 4). The cost controls count on it
  too: 60 photos per student is 5 photos × 12 listings.
- **Price history:** not stored. Editing a listing overwrites its price; only
  the current price is kept. (#131 changes this.)

## Decisions

| Request | Decision | Notes |
|---|---|---|
| More photos per listing | **Open**: Marketplace owner to decide | Raising the limit changes the shared migration (needs the group chat and Yerbatyr's review), the form, and the per-student photo and storage limits. If we don't do it for v1, it goes on the v2 list. |
| Price history | **Building it** (Arjun, Marketplace owner, changed Dec 1) | Draft PR #131: a listing page shows Past prices with markdowns and markups. Needs a new table (`listing_price_changes`), so it waits for the group-chat announcement and Yerbatyr's migration review. |

## Follow-ups

- [ ] Decide on the photo limit, and either open an issue (label
      `marketplace`, `user-test`) or add it to the v2 list.

## What we changed

- Nothing yet.
