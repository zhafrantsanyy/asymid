-- ASYM platform: core schema (members, content, learning, community, agent)
create schema if not exists private;

create type public.tier_level as enum ('free','circle','academy','private');
create type public.app_role as enum ('member','mentor','admin');
create type public.lesson_kind as enum ('video','practice','quiz','live');
create type public.event_kind as enum ('live','deadline','circle','private');
create type public.submission_status as enum ('submitted','graded','returned');
create type public.agent_status as enum ('draft','simulating','live','stopped');

-- ========== Members ==========
create table public.cohorts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  starts_on date not null,
  ends_on date not null,
  created_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text check (char_length(full_name) <= 80),
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  timezone text not null default 'Asia/Jakarta',
  notify_live boolean not null default true,
  notify_feedback boolean not null default true,
  notify_agent_report boolean not null default true,
  notify_agent_alert boolean not null default true,
  updated_at timestamptz not null default now()
);

create table public.memberships (
  user_id uuid primary key references auth.users(id) on delete cascade,
  tier public.tier_level not null default 'free',
  role public.app_role not null default 'member',
  cohort_id uuid references public.cohorts(id) on delete set null,
  period_end timestamptz,
  source text not null default 'signup',
  updated_at timestamptz not null default now()
);
create index memberships_cohort_idx on public.memberships(cohort_id);

-- ========== Content ==========
create table public.courses (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  description text,
  min_tier public.tier_level not null default 'academy',
  created_at timestamptz not null default now()
);

create table public.levels (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  code text not null,
  title text not null,
  weeks_label text,
  position int not null,
  unique (course_id, position)
);

create table public.lessons (
  id uuid primary key default gen_random_uuid(),
  level_id uuid not null references public.levels(id) on delete cascade,
  position int not null,
  title text not null,
  kind public.lesson_kind not null,
  duration_min int not null default 10,
  is_free_preview boolean not null default false,
  is_agent_gate boolean not null default false,
  unique (level_id, position)
);

create table public.lesson_content (
  lesson_id uuid primary key references public.lessons(id) on delete cascade,
  video_url text,
  body_md text,
  resources jsonb not null default '[]'::jsonb
);

create table public.quizzes (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null unique references public.lessons(id) on delete cascade,
  pass_score int not null default 70 check (pass_score between 0 and 100)
);

create table public.quiz_questions (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  position int not null,
  prompt text not null,
  options jsonb not null check (jsonb_typeof(options) = 'array'),
  unique (quiz_id, position)
);

-- answer keys live outside the API-exposed schema
create table private.quiz_keys (
  question_id uuid primary key references public.quiz_questions(id) on delete cascade,
  correct_index int not null
);

create table public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  answers jsonb not null,
  score int not null,
  passed boolean not null,
  created_at timestamptz not null default now()
);
create index quiz_attempts_user_quiz_idx on public.quiz_attempts(user_id, quiz_id, created_at desc);
create index quiz_attempts_quiz_idx on public.quiz_attempts(quiz_id);

create table public.lesson_progress (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  completed_at timestamptz not null default now(),
  primary key (user_id, lesson_id)
);
create index lesson_progress_lesson_idx on public.lesson_progress(lesson_id);

create table public.assignments (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  lesson_id uuid references public.lessons(id) on delete set null,
  cohort_id uuid references public.cohorts(id) on delete cascade,
  title text not null,
  description text,
  due_at timestamptz,
  created_at timestamptz not null default now()
);
create index assignments_course_idx on public.assignments(course_id);
create index assignments_lesson_idx on public.assignments(lesson_id);
create index assignments_cohort_idx on public.assignments(cohort_id);

create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  content text not null check (char_length(content) between 1 and 10000),
  link_url text check (link_url is null or link_url ~ '^https?://'),
  status public.submission_status not null default 'submitted',
  score int check (score between 0 and 100),
  feedback text,
  graded_by uuid references auth.users(id) on delete set null,
  graded_at timestamptz,
  submitted_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (assignment_id, user_id)
);
create index submissions_user_idx on public.submissions(user_id);
create index submissions_graded_by_idx on public.submissions(graded_by);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  kind public.event_kind not null default 'live',
  starts_at timestamptz not null,
  ends_at timestamptz,
  min_tier public.tier_level not null default 'academy',
  cohort_id uuid references public.cohorts(id) on delete cascade,
  description text,
  join_url text,
  recording_url text,
  created_at timestamptz not null default now()
);
create index events_starts_idx on public.events(starts_at);
create index events_cohort_idx on public.events(cohort_id);

create table public.certificates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  level_id uuid references public.levels(id) on delete cascade,
  kind text not null check (kind in ('level','program')),
  verify_code text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 12),
  issued_at timestamptz not null default now(),
  unique nulls not distinct (user_id, course_id, level_id, kind)
);
create index certificates_course_idx on public.certificates(course_id);
create index certificates_level_idx on public.certificates(level_id);

-- ========== Community ==========
create table public.channels (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text,
  min_tier public.tier_level not null default 'circle',
  requires_agent boolean not null default false,
  is_announcement boolean not null default false,
  cohort_id uuid references public.cohorts(id) on delete cascade,
  position int not null default 0
);
create index channels_cohort_idx on public.channels(cohort_id);

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references public.channels(id) on delete cascade,
  author_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  parent_id uuid references public.posts(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 4000),
  is_pinned boolean not null default false,
  created_at timestamptz not null default now(),
  edited_at timestamptz
);
create index posts_channel_created_idx on public.posts(channel_id, created_at desc);
create index posts_author_idx on public.posts(author_id);
create index posts_parent_idx on public.posts(parent_id);

create table public.post_reports (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  reporter_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  reason text check (char_length(reason) <= 500),
  created_at timestamptz not null default now(),
  unique (post_id, reporter_id)
);
create index post_reports_reporter_idx on public.post_reports(reporter_id);

-- ========== Agent ==========
create table public.agent_pools (
  id uuid primary key default gen_random_uuid(),
  pair text not null,
  fee_bps int not null,
  chain text not null,
  dex text not null,
  pool_address text,
  volatility text not null check (volatility in ('rendah','sedang','tinggi')),
  is_active boolean not null default true,
  position int not null default 0
);

create table public.agent_configs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  label text check (char_length(label) <= 60),
  wallet_address text check (wallet_address ~ '^0x[0-9a-fA-F]{40}$'),
  pool_id uuid references public.agent_pools(id),
  preset text check (preset in ('konservatif','seimbang','aktif')),
  capital_cap_usd numeric(12,2) check (capital_cap_usd > 0),
  range_width_pct numeric(5,2) not null default 10 check (range_width_pct between 1 and 50),
  rebalance_trigger text not null default 'out_of_range' check (rebalance_trigger in ('out_of_range','near_edge','notify_only')),
  max_rebalances_per_week int not null default 2 check (max_rebalances_per_week between 0 and 7),
  auto_stop_loss_pct numeric(5,2) not null default 8 check (auto_stop_loss_pct between 1 and 50),
  slippage_bps int not null default 50 check (slippage_bps between 1 and 100),
  status public.agent_status not null default 'draft',
  permission_grant_ref text,
  permission_expires_at timestamptz,
  permission_revoked_at timestamptz,
  disclosures_version text,
  disclosures_accepted_at timestamptz,
  simulation_started_at timestamptz,
  live_started_at timestamptz,
  stopped_at timestamptz,
  stop_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index agent_configs_user_idx on public.agent_configs(user_id);
create index agent_configs_pool_idx on public.agent_configs(pool_id);
create index agent_configs_status_idx on public.agent_configs(status) where status in ('simulating','live');

create table public.agent_events (
  id bigint generated always as identity primary key,
  agent_id uuid not null references public.agent_configs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  message text not null,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index agent_events_agent_idx on public.agent_events(agent_id, created_at desc);
create index agent_events_user_idx on public.agent_events(user_id);

create table public.agent_snapshots (
  id bigint generated always as identity primary key,
  agent_id uuid not null references public.agent_configs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  captured_at timestamptz not null default now(),
  is_simulated boolean not null default true,
  price numeric,
  range_lower numeric,
  range_upper numeric,
  in_range boolean,
  position_value_usd numeric(14,2),
  fees_usd numeric(14,2),
  il_usd numeric(14,2),
  net_vs_hodl_pct numeric(7,3)
);
create index agent_snapshots_agent_idx on public.agent_snapshots(agent_id, captured_at desc);
create index agent_snapshots_user_idx on public.agent_snapshots(user_id);

create table public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  title text not null,
  body text,
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications(user_id, created_at desc);
