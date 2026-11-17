# Announcements and Home

Yerbatyr owns this module as part of the foundation. Group leaders post announcements for their
groups, students follow groups, and Home shows a student's overview of every
module.

## Scope (v1)

- A feed of announcements from the groups you follow, with a tab for every
  group's announcements and a link to one group's announcements.
- A groups directory on the same page, where students follow and unfollow.
- Group leaders and admins post. The author or an admin edits and deletes,
  after confirming on the page.
- Home at `/`, with a section per module.

Comments, likes, notifications and a full group page wait for v2.

## Tables

`db/migrations/announcements/001_announcements.sql`

| Table | Columns | Notes |
|---|---|---|
| `group_followers` | `group_id`, `user_id`, `created_at` | Primary key on both ids. Cascades when the group or the user is deleted. |
| `announcements` | `id`, `group_id`, `author_id`, `title`, `body`, `pinned`, `created_at`, `updated_at` | Title 1 to 120 characters, body 1 to 5,000, checked by the database too. Deleting the group deletes its announcements. Deleting the author sets `author_id` to null. |

Indexes cover the feed order for one group and for all groups, "which groups
do I follow", and the author's posts in the last 24 hours.

Nothing sensitive is stored. The form refuses phone numbers and asks for no
home addresses.

## Pages

| Path | What it shows |
|---|---|
| `/announcements` | The feed (`?view=all` for every group, `?group=<slug>` for one), 50 per page with Show more (`?page=2`), and the groups directory |
| `/announcements/new` | Post announcement, for group leaders and admins |
| `/announcements/[id]` | One announcement in full, with Edit and Delete for the author or an admin |
| `/announcements/[id]/edit` | Edit the title, body and pinned |
| `/` | Home: latest announcements, your events and this week's, Marketplace's newest listings, Academics and Rideshare links |

Every page calls `requireUser()`. Copy follows
`design-system/voice-and-writing.md`.

## Rules

All in `lib/announcements/rules.ts`, checked again in the server actions.

- Students follow and unfollow. Group leaders and admins post.
- `canPostFor(viewer, groupId)` decides which groups someone can post for. For
  now any group leader can post for any group. When the `group_leaders` table
  lands, it changes to admins for any group and leaders for their own.
- The author or an admin edits and deletes. When an admin deletes someone
  else's announcement, the page says "remove", as the writing guide asks for
  moderation.
- The feed puts pinned announcements first, then the newest. Home shows the 5
  newest from followed groups.
- An author can post at most 10 announcements in any 24 hours. The message
  says when they can post again. The count and the insert share a lock per
  author, so two posts at once can't both get through.

## For the rest of the app

| Function | For |
|---|---|
| `deleteAnnouncementsDataForUser(tx, userId)` in `lib/announcements/account.ts` | Account deletion. Removes the student's follows. Their announcements stay with no author, since they belong to the group. |
| `seedAnnouncements(db)` in `lib/announcements/seed.ts` | `npm run db:seed`: sample follows and 6 announcements across the 3 seed groups |
| `latestFromFollowed(db, userId)` in `lib/announcements/queries.ts` | Home |

Home reads Events through `getMyEvents()` and `getUpcomingEvents()` and
Marketplace through its listing store, and each section shows its own error if
that module fails.

## Tests

`tests/announcements/rules.test.ts` (rules and formats) and
`tests/announcements/db.test.ts` (PGlite: migration, follows, feed order and
pages, permissions, the daily limit, length checks, account deletion, seed).
Run with `npm test`.

## Screenshots

`docs/screenshots/home-dashboard.jpg`, `docs/screenshots/announcements-feed.jpg`
and `docs/screenshots/announcements-groups-phone-dark.jpg`.
