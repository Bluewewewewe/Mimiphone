-- 米米自习室（3D 番茄钟教室）后端表
-- 在 Supabase → SQL Editor 里整段跑一次即可，可重复执行。
-- 依赖 public.users(id) 已存在。

-- 1. 座位：谁坐在哪、现在什么状态
create table if not exists public.study_seats (
  id bigserial primary key,
  class_id int not null,
  seat_id int not null,
  user_id uuid not null references public.users(id) on delete cascade,
  username text,
  look int not null default 0,
  phase text not null default 'idle',
  task text,
  focus_mode boolean not null default false,
  joined_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  unique (class_id, seat_id)
);
create index if not exists study_seats_user_idx on public.study_seats (user_id);
create index if not exists study_seats_seen_idx on public.study_seats (last_seen);

-- 2. 每次专注的流水
create table if not exists public.study_sessions (
  id bigserial primary key,
  user_id uuid not null references public.users(id) on delete cascade,
  username text,
  task text,
  mode text,
  set_min int,
  started_at timestamptz,
  ended_at timestamptz,
  actual_ms bigint not null default 0,
  pauses int not null default 0,
  pause_ms bigint not null default 0,
  status text not null,
  reward int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists study_sessions_user_idx on public.study_sessions (user_id, started_at desc);

-- 3. 每日汇总（排行用）
create table if not exists public.study_daily (
  user_id uuid not null references public.users(id) on delete cascade,
  day date not null,
  username text,
  look int not null default 0,
  focus_ms bigint not null default 0,
  coins int not null default 0,
  count int not null default 0,
  bonus boolean not null default false,
  primary key (user_id, day)
);
create index if not exists study_daily_day_idx on public.study_daily (day, focus_ms desc);
alter table public.study_daily add column if not exists look int not null default 0;

-- 4. 自习币钱包（独立于米米币）
create table if not exists public.study_wallet (
  user_id uuid primary key references public.users(id) on delete cascade,
  coins int not null default 0,
  confiscated int not null default 0,
  updated_at timestamptz not null default now()
);

-- 5. 传纸条
create table if not exists public.study_notes (
  id bigserial primary key,
  from_user uuid not null,
  from_name text,
  to_user uuid not null,
  text text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists study_notes_to_idx on public.study_notes (to_user, read_at);

-- 6. 纸飞机
create table if not exists public.study_planes (
  id bigserial primary key,
  class_id int not null,
  from_user uuid not null,
  from_name text,
  text text,
  x real not null default 0,
  z real not null default 0,
  status text not null default 'AVAILABLE',
  created_at timestamptz not null default now(),
  picked_by uuid,
  picked_at timestamptz,
  resolved_at timestamptz
);
create index if not exists study_planes_class_idx on public.study_planes (class_id, status);

-- 只允许服务端 service_role 访问（前端一律走 /api/study）
alter table public.study_seats enable row level security;
alter table public.study_sessions enable row level security;
alter table public.study_daily enable row level security;
alter table public.study_wallet enable row level security;
alter table public.study_notes enable row level security;
alter table public.study_planes enable row level security;
