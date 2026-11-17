-- Events: which group leaders lead which groups (SA-16, issue #56). A group
-- leader may only host events under groups they lead; admins may use any
-- group. Admins assign leaders on /events/group-leaders.
--
-- Owned by Events because the foundation has no leader-to-group relation
-- yet. If the foundation adds one, Events should switch to it and drop this.
-- Deleting a group or an account deletes its rows (on delete cascade).
--
-- Shared migration folder: announce it in the group chat before merging.

create table group_leaders (
  group_id    integer not null references groups (id) on delete cascade,
  user_id     integer not null references users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (group_id, user_id)
);

create index group_leaders_user_id_idx on group_leaders (user_id);
