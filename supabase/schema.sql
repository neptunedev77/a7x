-- a7x: one row per finished game.
-- Supabase → SQL Editor → New query → paste this → Run.

create table if not exists public.scores (
  id         bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  name       text        not null check (char_length(name) between 2 and 16),
  score      integer     not null check (score between 0 and 5000),
  country    text,
  device     text,
  ip         inet,
  game_id    uuid        not null unique -- the same game can't be saved twice
);

create index if not exists scores_ip_created_at on public.scores (ip, created_at desc);
create index if not exists scores_score on public.scores (score desc);

-- Only the server (secret key) can read or write: it holds IP addresses.
alter table public.scores enable row level security;
revoke all on public.scores from anon, authenticated;
grant select, insert on public.scores to service_role;
