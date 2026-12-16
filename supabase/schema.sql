-- Jalankan seluruh SQL ini di Supabase SQL Editor.
create table if not exists public.team_income (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  source text not null,
  usd numeric(14,2) not null check (usd > 0),
  rate numeric(14,2) not null check (rate > 0),
  amount_idr bigint not null check (amount_idr > 0),
  created_at timestamptz not null default now()
);

create table if not exists public.team_movements (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  description text not null,
  type text not null check (type in ('in','out')),
  amount bigint not null check (amount > 0),
  created_at timestamptz not null default now()
);

-- Hubungkan mutasi uang masuk otomatis dengan transaksi pendapatan.
alter table public.team_movements
  add column if not exists income_id uuid references public.team_income(id) on delete cascade;
create unique index if not exists team_movements_income_id_unique
  on public.team_movements(income_id) where income_id is not null;

-- Masukkan juga pendapatan lama ke mutasi, tanpa membuat duplikat.
insert into public.team_movements (date, description, type, amount, income_id)
select i.date, 'Pendapatan: ' || i.source, 'in', i.amount_idr, i.id
from public.team_income i
where not exists (
  select 1 from public.team_movements m where m.income_id = i.id
);

create table if not exists public.team_settings (
  id integer primary key check (id = 1),
  opening_balance bigint not null default 0,
  updated_at timestamptz not null default now()
);
insert into public.team_settings (id, opening_balance) values (1, 0) on conflict (id) do nothing;

-- Untuk aplikasi tim internal: aktifkan RLS dan batasi akses sesuai kebutuhan.
-- Kebijakan di bawah mengizinkan akses anon; gunakan hanya pada project privat
-- yang memang dibatasi pengguna tepercaya. Ganti dengan Supabase Auth/RLS sebelum publikasi.
alter table public.team_income enable row level security;
alter table public.team_movements enable row level security;
alter table public.team_settings enable row level security;

create policy "team income access" on public.team_income for all to anon, authenticated using (true) with check (true);
create policy "team movements access" on public.team_movements for all to anon, authenticated using (true) with check (true);
create policy "team settings access" on public.team_settings for all to anon, authenticated using (true) with check (true);