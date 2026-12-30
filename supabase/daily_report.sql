create extension if not exists pgcrypto;

create table if not exists public.team_stores (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.team_daily_reports (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.team_stores(id) on delete restrict,
  report_date date not null,
  sales_usd numeric(14,2) not null default 0 check (sales_usd >= 0),
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (store_id, report_date)
);

alter table public.team_stores enable row level security;
alter table public.team_daily_reports enable row level security;
drop policy if exists "team stores access" on public.team_stores;
create policy "team stores access" on public.team_stores for all to anon, authenticated using (true) with check (true);
drop policy if exists "team daily reports access" on public.team_daily_reports;
create policy "team daily reports access" on public.team_daily_reports for all to anon, authenticated using (true) with check (true);
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.team_stores, public.team_daily_reports to anon, authenticated;