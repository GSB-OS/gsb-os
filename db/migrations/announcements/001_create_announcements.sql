-- Announcements: group leaders post updates, students follow groups.
-- Module migration (Yerbatyr). Announce changes in the group chat first.
--
-- Nothing personal is stored here: announcements are public to every
-- signed-in student, and the author is only a user id (names come from
-- lib/db/directory.ts). Deleting an account removes the student's follows;
-- announcements they posted stay up without their name, like Events.

create table group_follows (
  user_id     integer not null references users (id) on delete cascade,
  group_id    integer not null references groups (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (user_id, group_id)
);

create index group_follows_group_id_idx on group_follows (group_id);

create table announcements (
  id          integer generated always as identity primary key,
  group_id    integer not null references groups (id) on delete cascade,
  author_id   integer references users (id) on delete set null,
  title       text not null check (char_length(title) between 1 and 120),
  body        text not null check (char_length(body) between 1 and 4000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Newest first (by when it was posted, id breaking ties), overall and per
-- group; and per author for the posting limit.
create index announcements_created_idx on announcements (created_at desc, id desc);
create index announcements_group_created_idx on announcements (group_id, created_at desc, id desc);
create index announcements_author_created_idx on announcements (author_id, created_at);
