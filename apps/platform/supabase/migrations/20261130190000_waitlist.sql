-- Public landing-page waitlist (apps/landing). Anyone may insert; nobody but the service role may read.
create table if not exists public.waitlist (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  email text not null check (char_length(email) <= 120 and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  level text not null check (level in ('saham','crypto','defi','lp')),
  consent boolean not null check (consent),
  source text not null default 'landing-web' check (char_length(source) <= 40),
  referrer text check (referrer is null or char_length(referrer) <= 300)
);

create unique index if not exists waitlist_email_unique on public.waitlist (lower(email));
create index if not exists waitlist_created_at_idx on public.waitlist (created_at desc);

alter table public.waitlist enable row level security;

revoke all on table public.waitlist from anon, authenticated;
grant insert (name, email, level, consent, source, referrer) on table public.waitlist to anon, authenticated;

drop policy if exists "Anyone can join the waitlist" on public.waitlist;
create policy "Anyone can join the waitlist"
  on public.waitlist
  for insert
  to anon, authenticated
  with check (consent = true);

comment on table public.waitlist is 'Founding batch waitlist from the public ASYM landing page. Insert-only for anon; read via dashboard/service role.';
