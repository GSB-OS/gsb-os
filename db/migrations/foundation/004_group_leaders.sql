-- Foundation: which group leaders lead which groups (issue #56, SA-16).
-- Shared migration (Yerbatyr's folder). Announce it in the group chat and get
-- the group's OK before it's merged to main. Numbered 004 because other
-- foundation branches may add 002 and 003.
--
-- Events uses it so a group_leader can only post or edit events for the
-- groups they lead. Admins can post for any group and need no rows here.
-- Deleting a user or a group deletes their rows, so account deletion leaves
-- nothing behind.

create table if not exists group_leaders (
  group_id    integer not null references groups (id) on delete cascade,
  user_id     integer not null references users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (group_id, user_id)
);

-- "Which groups does this leader lead?" for the event form and its checks.
create index if not exists group_leaders_user_id_idx on group_leaders (user_id);
