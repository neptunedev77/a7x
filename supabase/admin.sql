-- a7x: what the /admin page needs, on top of schema.sql. Safe to run again.
-- Supabase → SQL Editor → New query → paste this → Run.

-- One row per visit. "visitor" is a scrambled code, not the IP address.
create table if not exists public.visits (
  id         bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  visitor    text        not null,
  source     text        not null,
  country    text,
  device     text
);
create index if not exists visits_created_at on public.visits (created_at desc);
create index if not exists visits_visitor on public.visits (visitor, created_at desc);
create index if not exists scores_created_at on public.scores (created_at desc);

-- Wrong passwords on /admin, to block someone guessing.
create table if not exists public.admin_fails (
  id         bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  ip         text
);
create index if not exists admin_fails_created_at on public.admin_fails (created_at desc);

-- Only the server (secret key) gets in.
alter table public.visits enable row level security;
alter table public.admin_fails enable row level security;
revoke all on public.visits, public.admin_fails from anon, authenticated;
grant select, insert on public.visits, public.admin_fails to service_role;

-- The numbers on the page, for the last "days" days (Lisbon time, today included).
create or replace function public.admin_stats(days integer) returns json
language sql stable set search_path = '' as $$
  with span as (
    select (now() at time zone 'Europe/Lisbon')::date as today,
           least(greatest(days, 1), 366) as n
  ), start as (
    select ((today - (n - 1))::timestamp at time zone 'Europe/Lisbon') as at from span
  ), v as (
    select visitor, source, country, device, (created_at at time zone 'Europe/Lisbon')::date as day
    from public.visits where created_at >= (select at from start)
  ), s as (
    select score, ip, (created_at at time zone 'Europe/Lisbon')::date as day
    from public.scores where created_at >= (select at from start)
  )
  select json_build_object(
    'visits',   (select count(*) from v),
    'visitors', (select count(distinct visitor) from v),
    'games',    (select count(*) from s),
    'players',  (select count(distinct ip) from s),
    'average',  (select round(avg(score)) from s),
    'best',     (select max(score) from s),
    'daily', (
      select json_agg(json_build_object(
        'day', to_char(d.day, 'YYYY-MM-DD'),
        'visitors', (select count(distinct visitor) from v where v.day = d.day),
        'games', (select count(*) from s where s.day = d.day)
      ) order by d.day)
      from (select today - g as day from span, generate_series(0, n - 1) g) d
    ),
    'sources',   (select coalesce(json_agg(json_build_array(k, c) order by c desc, k), '[]') from (select source as k, count(distinct visitor) as c from v group by 1) x),
    'countries', (select coalesce(json_agg(json_build_array(k, c) order by c desc, k), '[]') from (select coalesce(country, '') as k, count(distinct visitor) as c from v group by 1) x),
    'devices',   (select coalesce(json_agg(json_build_array(k, c) order by c desc, k), '[]') from (select coalesce(device, 'Other') as k, count(distinct visitor) as c from v group by 1) x)
  )
$$;
revoke execute on function public.admin_stats(integer) from public, anon, authenticated;
grant execute on function public.admin_stats(integer) to service_role;
