-- The Announcements tables record who follows which group and the
-- announcements group leaders post. The schema is in
-- docs/modules/announcements.md. This is a shared migration owned by the
-- foundation (Yerbatyr).
--
-- Nothing sensitive is stored. An announcement is a group, a title and a
-- body, and following is a pair of ids. Phone numbers are refused by the app
-- (lib/announcements/rules.ts), and the form says not to include home
-- addresses.

create table group_followers (
  group_id    integer not null references groups (id) on delete cascade,
  user_id     integer not null references users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (group_id, user_id)
);

-- The primary key starts with group_id, so "which groups do I follow" needs
-- its own index.
create index group_followers_user_idx on group_followers (user_id, group_id);

create table announcements (
  id          integer generated always as identity primary key,
  group_id    integer not null references groups (id) on delete cascade,
  -- Set to null when the author deletes their account. The announcement
  -- belongs to the group, so it stays (lib/announcements/account.ts).
  author_id   integer references users (id) on delete set null,
  title       text not null check (char_length(title) between 1 and 120),
  body        text not null check (char_length(body) between 1 and 5000),
  pinned      boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- The feed order (pinned first, then newest) for one group (and, through
-- group_followers, for the groups a student follows).
create index announcements_group_feed_idx on announcements (group_id, pinned desc, created_at desc, id desc);
-- The "All groups" feed, in the same order.
create index announcements_feed_idx on announcements (pinned desc, created_at desc, id desc);
-- The daily posting limit counts an author's announcements in the last 24 hours.
create index announcements_author_created_idx on announcements (author_id, created_at);
