-- Academics course reference data, student reviews and bidding tips.
-- Schema from docs/modules/academics.md ("Data model"). This is a shared
-- migration. The module owner (Bruno) announces it in the group chat, and
-- Yerbatyr reviews it before it's merged to main.
--
-- Two kinds of tables live here.
--
-- Reference tables hold public course information and course-level aggregates
-- of the official evaluations. `npm run academics:load` fills them in one
-- transaction from files that are in git only: the five public CSVs in
-- data/academics/ and the JSON that scripts/academics/build_app_data.py writes
-- to prototype/data/academics/. The login-only exports that JSON is built from
-- stay on the module owner's machine and never reach the database.
--
-- Student-owned tables (academics_course_reviews, academics_bidding_tips) are
-- written by students in the app. A reference reload never touches them.
-- Courses are updated in place by code, so their ids stay the same, and a
-- course with reviews or tips is marked inactive instead of deleted.
--
-- No evaluation comment text and no per-respondent answers. Comments appear
-- only as counts per course, term and topic, and as Claude's paraphrased
-- summary. No grades, GPA, transcript data, bid points or bid results,
-- financial data, home addresses or phone numbers. Professors are a name, a
-- slug and the courses they teach.

-- Every GSB course in the public catalog (courses.csv), plus the few courses
-- the app lists that only appear in MyGSB. `in_catalog` marks the MBA courses
-- the /academics page lists. The summary columns after `in_catalog` come from
-- prototype/data/academics/courses.json and are null or empty for the rest.
create table if not exists academics_courses (
  id                   integer generated always as identity primary key,
  code                 text not null unique,           -- 'STRAMGT 209'
  slug                 text not null unique,           -- 'stramgt-209', used in URLs
  subject              text not null,                  -- 'STRAMGT'
  number               text,                           -- '209'
  title                text not null,
  description          text,
  area                 text,                           -- 'Strategy'
  units_min            smallint,
  units_max            smallint,
  grading_basis        text,                           -- 'GSB Letter Graded'
  career               text,                           -- 'GSB' or 'UG'
  career_level         text check (career_level in ('mba', 'phd', 'undergrad')),
  terms_offered        text[] not null default '{}',   -- ExploreCourses terms this year
  in_catalog           boolean not null default false,
  category             text check (category in ('Core', 'Management Foundations', 'Elective')),
  requirement_group    text,                           -- 'Data Analysis and Decision Making'
  core_level           text,                           -- 'Base', 'Accelerated', 'Advanced'
  units                smallint,
  offered_2026_27      text[] not null default '{}',   -- quarters, in calendar order
  instructors_2026_27  text[] not null default '{}',
  -- Averages of the per-term evaluation scores (1 to 5), rounded by the build script.
  rating_content       double precision check (rating_content between 0 and 5),
  rating_teaching      double precision check (rating_teaching between 0 and 5),
  rating_learning      double precision check (rating_learning between 0 and 5),
  -- False once a course drops out of the sources but still has reviews or tips.
  active               boolean not null default true,
  updated_at           timestamptz not null default now()
);

create index if not exists academics_courses_catalog_idx on academics_courses (in_catalog, category);
create index if not exists academics_courses_subject_idx on academics_courses (subject);
create index if not exists academics_courses_offered_idx on academics_courses using gin (offered_2026_27);

-- Teaching instructors (role PI or SI). Name and slug only.
create table if not exists academics_professors (
  id    integer generated always as identity primary key,
  slug  text not null unique,
  name  text not null
);

-- Who teaches which course in which term, e.g. term '2026-2027 Autumn'.
create table if not exists academics_course_professors (
  course_id     integer not null references academics_courses (id) on delete cascade,
  professor_id  integer not null references academics_professors (id) on delete cascade,
  term          text not null,
  primary key (course_id, professor_id, term)
);

create index if not exists academics_course_professors_professor_idx on academics_course_professors (professor_id);

-- Scheduled sections from ExploreCourses with their official attributes.
-- Enrollment counts are a public snapshot from the fetch date.
create table if not exists academics_sections (
  id                 integer generated always as identity primary key,
  course_id          integer not null references academics_courses (id) on delete cascade,
  term               text not null,                  -- '2026-2027 Autumn'
  section            text not null,                  -- '01'
  component          text not null,                  -- 'CAS', 'LEC', ...
  instructors        text not null default '',       -- names separated by '; '
  days               text not null default '',
  start_time         text not null default '',       -- '8:15:00 AM', as published
  end_time           text not null default '',
  location           text not null default '',
  start_date         date,
  end_date           date,
  units              text not null default '',       -- '3' or a range like '1-7'
  enrolled           integer,
  capacity           integer,
  waitlist           integer,
  enroll_status      text not null default '',
  open_to            text not null default '',
  format             text not null default '',
  grading_breakdown  text not null default '',
  pass_fail          text not null default '',
  exams              text not null default '',
  projects           text not null default '',
  attendance         text not null default '',
  capacity_note      text not null default '',
  cross_listed       text not null default '',
  csi_certificate    boolean not null default false,
  notes              text not null default '',
  unique (course_id, term, section, component)
);

-- Course-level properties the build script derives from the 2026-27 sections
-- (exam format, group project, grading weights and so on). One row per course
-- that has sections this year.
create table if not exists academics_course_properties (
  course_id             integer primary key references academics_courses (id) on delete cascade,
  exam                  text,
  final_exam            boolean,
  midterm               boolean,
  projects              text,
  group_project         boolean,
  format                text,
  grading_breakdown     text,
  participation_pct     smallint check (participation_pct between 0 and 100),
  attendance_mandatory  boolean not null,
  pass_fail             text,
  open_to               text,
  csi_certificate       boolean not null
);

create index if not exists academics_course_properties_filters_idx
  on academics_course_properties (final_exam, group_project);

-- Official evaluation scores, one row per course, instructor and term.
-- The three percentage arrays are the share of responses at each score from 1
-- to 5. `comment_count` is how many comments that term had.
create table if not exists academics_evaluations (
  id             integer generated always as identity primary key,
  course_id      integer not null references academics_courses (id) on delete cascade,
  instructor     text not null,
  term           text not null,                      -- 'Winter 2025-2026'
  term_sort      integer not null,                   -- 20251 for Winter 2025-2026
  comment_count  integer not null default 0 check (comment_count >= 0),
  content_avg    double precision check (content_avg between 0 and 5),
  teaching_avg   double precision check (teaching_avg between 0 and 5),
  learning_avg   double precision check (learning_avg between 0 and 5),
  content_pct    double precision[] not null,
  teaching_pct   double precision[] not null,
  learning_pct   double precision[] not null,
  unique (course_id, instructor, term)
);

-- Comment totals per course. The two answer columns count how many commenters
-- gave each answer, e.g. {"Slight": 48, "Moderate": 133, "Extensive": 39}.
-- Only courses with comments have a row.
create table if not exists academics_comment_stats (
  course_id              integer primary key references academics_courses (id) on delete cascade,
  comment_count          integer not null check (comment_count >= 0),
  respondent_background  jsonb not null default '{}',  -- background in the subject
  career_relevance       jsonb not null default '{}'   -- relation to their career
);

-- How many comments mention each topic (cold calling, group projects and so
-- on), counted by the build script. `position` keeps the JSON's order, most
-- mentioned first.
create table if not exists academics_comment_signals (
  course_id  integer not null references academics_courses (id) on delete cascade,
  signal_id  text not null,
  position   smallint not null,
  label      text not null,
  mentions   integer not null,
  negations  integer not null,
  share      double precision not null,
  primary key (course_id, signal_id)
);

-- Claude's paraphrased summary of a course's comments
-- (scripts/academics/summarize_comments.py).
create table if not exists academics_comment_insights (
  course_id  integer primary key references academics_courses (id) on delete cascade,
  insights   jsonb not null
);

-- Facts Claude extracted from the course's latest syllabus
-- (scripts/academics/summarize_syllabi.py). The two generated columns are the
-- ones the catalog filters on.
create table if not exists academics_syllabus_facts (
  course_id     integer primary key references academics_courses (id) on delete cascade,
  facts         jsonb not null,
  ai_policy     text generated always as (facts -> 'ai_policy' ->> 'stance') stored,
  cold_calling  text generated always as (facts -> 'cold_calling' ->> 'status') stored
);

-- Elective sections that filled in the 2025-26 lottery and the round they
-- closed in. These are section-level results. Nobody's own bids are stored.
create table if not exists academics_elective_rounds (
  id                  integer generated always as identity primary key,
  course_id           integer not null references academics_courses (id) on delete cascade,
  registration_round  text not null,                 -- 'Winter Quarter Elective Registration 2025-26'
  quarter             text not null,
  section             text not null,
  primary_instructor  text not null default '',
  rounds_closed       text not null,                 -- '0' to '7', or 'MBA1 Registration'
  closed_round        smallint generated always as (
    case when rounds_closed ~ '^[0-9]+$' then rounds_closed::smallint end
  ) stored
);

create index if not exists academics_elective_rounds_course_idx on academics_elective_rounds (course_id);

-- Past and current sections of each course with their section rating
-- (MyGSB lists 2024-25 to 2026-27).
create table if not exists academics_section_history (
  id                   integer generated always as identity primary key,
  course_id            integer not null references academics_courses (id) on delete cascade,
  academic_year        text not null,                -- '2025-2026'
  quarter              text not null,
  section              text not null,
  instructors          text not null default '',
  section_eval_rating  double precision check (section_eval_rating between 0 and 5),
  unique (course_id, academic_year, quarter, section)
);

-- Faculty listed as GSBGEN 390 (independent study) sponsors, per quarter.
-- Some sponsors don't teach a listed course, so professor_id can be null.
create table if not exists academics_gsbgen390_sponsors (
  term            text not null,                     -- '2026-2027 Autumn'
  professor_slug  text not null,
  name            text not null,
  professor_id    integer references academics_professors (id) on delete set null,
  primary key (term, professor_slug)
);

-- One row per reference table per load, with when it ran, which committed
-- files it read and how many rows the table held afterwards.
create table if not exists academics_data_loads (
  id          integer generated always as identity primary key,
  loaded_at   timestamptz not null default now(),
  table_name  text not null,
  source      text not null,
  row_count   integer not null
);

create index if not exists academics_data_loads_table_idx on academics_data_loads (table_name, loaded_at desc);

-- One review per student per course, with a 1 to 5 rating and 20 to 2,000
-- characters of text. Shown without the author's name. `user_id` is kept to
-- enforce one review each and to let authors edit, and deleting the account
-- deletes the review. Courses can't be deleted while they have reviews
-- (`on delete restrict`), so a reference reload can never remove one.
create table if not exists academics_course_reviews (
  id            integer generated always as identity primary key,
  course_id     integer not null references academics_courses (id) on delete restrict,
  user_id       integer not null references users (id) on delete cascade,
  professor_id  integer references academics_professors (id) on delete set null,
  rating        smallint not null check (rating between 1 and 5),
  body          text not null check (char_length(btrim(body)) between 20 and 2000),
  term_taken    text check (char_length(term_taken) <= 40),  -- 'Autumn 2026'
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (course_id, user_id)
);

create index if not exists academics_course_reviews_user_idx on academics_course_reviews (user_id);
create index if not exists academics_course_reviews_professor_idx on academics_course_reviews (professor_id);

-- General bidding advice per course, 10 to 500 characters ("clears in round 1,
-- bid early"). Never anyone's own bid points or results.
create table if not exists academics_bidding_tips (
  id          integer generated always as identity primary key,
  course_id   integer not null references academics_courses (id) on delete restrict,
  user_id     integer not null references users (id) on delete cascade,
  body        text not null check (char_length(btrim(body)) between 10 and 500),
  created_at  timestamptz not null default now()
);

create index if not exists academics_bidding_tips_course_idx on academics_bidding_tips (course_id, created_at desc);
create index if not exists academics_bidding_tips_user_idx on academics_bidding_tips (user_id);
