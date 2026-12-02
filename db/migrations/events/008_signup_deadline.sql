-- When sign-ups close, for events that fill up (user test, Dec 2: "Skiebel
-- sells out, so the trip date doesn't matter, the deadline matters").
-- Optional. Set when an event is shared (/events/share, or the admin's list);
-- shown on the card and the event page. It must come before the event ends.
alter table events add column if not exists signup_deadline timestamptz;

alter table events drop constraint if exists events_signup_deadline_before_end;
alter table events add constraint events_signup_deadline_before_end
  check (signup_deadline is null or signup_deadline < ends_at);
