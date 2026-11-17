-- Rideshare: trips (shown as "rides"), their members, and a join/leave log.
-- Schema from docs/modules/rideshare.md ("Data model"), approved by Yerbatyr.
--
-- Nothing sensitive is stored: no phone numbers, street addresses, payment
-- handles or payment data. Origin and destination are general places.
--
-- Everything a student types is encrypted by the app before it gets here
-- (lib/rideshare/crypto.ts: AES-256-GCM with a key per student), so these
-- *_enc columns hold ciphertext only. The plain columns are the ones the
-- queries need to filter and sort on: times, sizes, status and fixed choices.

create table trips (
  id               integer generated always as identity primary key,
  organizer_id     integer not null references users (id) on delete cascade,
  -- Browse filter: an airport code for airport rides, otherwise a preset place.
  destination_key  text not null check (destination_key in ('sfo', 'sjc', 'oak', 'sf', 'tahoe', 'other')),
  airport          text check (airport in ('SFO', 'SJC', 'OAK')),
  direction        text check (direction in ('to_airport', 'from_airport')),
  depart_at        timestamptz not null,
  flex_minutes     integer check (flex_minutes between 0 and 120),
  max_people       integer not null default 4 check (max_people between 2 and 6),
  transport        text check (transport in ('rideshare', 'own_car')),
  status           text not null default 'open' check (status in ('open', 'closed')),
  created_at       timestamptz not null default now(),
  closed_at        timestamptz,
  -- Encrypted under the organizer's key.
  destination_enc  text not null,
  origin_area_enc  text not null,
  notes_enc        text,
  fare_enc         text,
  check ((airport is null) = (direction is null)),
  check ((status = 'closed') = (closed_at is not null))
);

create table trip_members (
  trip_id     integer not null references trips (id) on delete cascade,
  user_id     integer not null references users (id) on delete cascade,
  joined_at   timestamptz not null default now(),
  -- The member's own flight number and date, encrypted under their key.
  flight_enc  text,
  primary key (trip_id, user_id)
);

-- Who joined and left, for the organizer (security audit SA-20) and for the
-- per-student join limit. Kept when someone leaves; removed with the trip or
-- the account.
create table trip_activity (
  id       integer generated always as identity primary key,
  trip_id  integer not null references trips (id) on delete cascade,
  user_id  integer not null references users (id) on delete cascade,
  action   text not null check (action in ('joined', 'left')),
  at       timestamptz not null default now()
);

create index trips_depart_at_idx on trips (depart_at);
create index trips_destination_depart_idx on trips (destination_key, depart_at);
create index trips_organizer_created_idx on trips (organizer_id, created_at);
create index trip_members_user_idx on trip_members (user_id);
create index trip_activity_trip_idx on trip_activity (trip_id, at);
create index trip_activity_user_action_idx on trip_activity (user_id, action, at);
