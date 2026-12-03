-- ASYM Agent: pondasi non-custodial + langganan (bukan performance fee)
--
-- 1. Agent v1 berjalan di Solana / Meteora DLMM. agent_configs dapat kolom jaringan, brankas (vault) dan
--    keeper. Jaringan dikunci ke devnet di level database: fase ini tidak ada dana sungguhan.
-- 2. agent_plans + agent_subscriptions: biaya Agent = langganan flat per bulan/tahun.
--    Sengaja TIDAK ada kolom yang terkait profit/PnL member, jadi performance fee tidak bisa dibuat di skema ini.
-- 3. agent_go_live mewajibkan akses Agent aktif (tier Academy/Private yang masih berlaku, atau langganan Agent aktif).

-- ========== 1. Non-custodial fields (Solana) ==========
-- Alamat wallet sekarang alamat Solana (base58), bukan 0x.
alter table public.agent_configs drop constraint if exists agent_configs_wallet_address_check;
update public.agent_configs set wallet_address = null where wallet_address !~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$';
alter table public.agent_configs add constraint agent_configs_wallet_address_check
  check (wallet_address ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$');

-- Preset: Santai / Seimbang / Aktif (konservatif -> santai).
alter table public.agent_configs drop constraint if exists agent_configs_preset_check;
update public.agent_configs set preset = 'santai' where preset = 'konservatif';
alter table public.agent_configs add constraint agent_configs_preset_check
  check (preset in ('santai','seimbang','aktif'));

alter table public.agent_configs
  add column network text not null default 'solana-devnet'
    check (network in ('solana-devnet')),  -- Mainnet belum diizinkan.
  add column vault_address text check (vault_address ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  add column keeper_address text check (keeper_address ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$');

comment on column public.agent_configs.vault_address is
  'Brankas milik member (PDA program asym-vault). Dana & posisi LP ada di sini; hanya member yang bisa menarik keluar.';
comment on column public.agent_configs.keeper_address is
  'Kunci keeper Agent. Hanya boleh memanggil instruksi Meteora DLMM yang di-whitelist, tanpa transfer. Bisa dicabut member kapan saja.';

grant update (vault_address) on public.agent_configs to authenticated;

-- Pool Meteora DLMM SOL/USDC (bin step 10 = 0,1%). Pool EVM lama dinonaktifkan.
update public.agent_pools set is_active = false where dex <> 'Meteora DLMM';
insert into public.agent_pools (pair, fee_bps, chain, dex, volatility, position)
select 'SOL/USDC', 10, 'Solana Devnet', 'Meteora DLMM', 'sedang', 10
where not exists (select 1 from public.agent_pools where chain = 'Solana Devnet' and pair = 'SOL/USDC');

-- ========== 2. Subscription billing ==========
create table public.agent_plans (
  id text primary key,                         -- 'lite' | 'pro'
  name text not null,
  max_positions int not null check (max_positions > 0),
  max_capital_usd numeric(12,2) not null check (max_capital_usd > 0),
  price_idr_month int check (price_idr_month >= 0),  -- null = harga belum ditetapkan
  price_idr_year int check (price_idr_year >= 0),
  is_active boolean not null default true
);
comment on table public.agent_plans is 'Paket langganan Agent. Biaya flat; tidak pernah dihitung dari profit member.';

insert into public.agent_plans (id, name, max_positions, max_capital_usd) values
  ('lite', 'Agent Lite', 1, 5000),
  ('pro', 'Agent Pro', 5, 50000)
on conflict (id) do nothing;

create type public.agent_sub_status as enum ('active', 'past_due', 'canceled');

create table public.agent_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_id text not null references public.agent_plans(id),
  status public.agent_sub_status not null default 'active',
  billing_interval text not null check (billing_interval in ('month', 'year')),
  current_period_end timestamptz not null,
  provider text,          -- mis. 'midtrans', 'xendit', 'manual'
  provider_ref text,
  canceled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index agent_subscriptions_user_idx on public.agent_subscriptions(user_id);
create index agent_subscriptions_plan_idx on public.agent_subscriptions(plan_id);
create trigger agent_subscriptions_touch before update on public.agent_subscriptions
  for each row execute function private.touch_updated_at();

alter table public.agent_plans enable row level security;
alter table public.agent_subscriptions enable row level security;
create policy "plans readable" on public.agent_plans for select to authenticated using (true);
create policy "own subscriptions or staff" on public.agent_subscriptions for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_staff()));
-- Tidak ada insert/update untuk member: langganan hanya ditulis oleh webhook pembayaran / admin (service role).
grant select on public.agent_plans, public.agent_subscriptions to authenticated;

-- Akses Agent: tier Academy/Private yang masih berlaku (Agent termasuk di paket), atau langganan Agent aktif.
create or replace function private.has_agent_billing(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.tier_rank(private.tier_of(p_user)) >= private.tier_rank('academy')
      or exists (select 1 from public.agent_subscriptions s
                  where s.user_id = p_user and s.status = 'active' and s.current_period_end > now());
$$;
revoke all on function private.has_agent_billing(uuid) from public, anon;
grant execute on function private.has_agent_billing(uuid) to authenticated;

-- ========== 3. go-live mewajibkan akses aktif ==========
create or replace function public.agent_go_live(p_agent uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.agent_configs := private.own_agent(p_agent);
begin
  if r.user_id <> auth.uid() then raise exception 'Hanya pemilik yang bisa menjalankan Agent' using errcode = '42501'; end if;
  if not private.is_agent_eligible() then raise exception 'Agent terbuka untuk Academy/Private yang sudah lulus Ujian L3' using errcode = '42501'; end if;
  if not private.has_agent_billing(r.user_id) then raise exception 'Langganan Agent tidak aktif' using errcode = '42501'; end if;
  if r.status <> 'simulating' then raise exception 'Agent harus selesai mode simulasi dulu'; end if;
  if r.simulation_started_at > now() - interval '7 days' then
    raise exception 'Simulasi baru bisa selesai pada %', to_char((r.simulation_started_at + interval '7 days') at time zone 'Asia/Jakarta', 'DD Mon YYYY HH24:MI "WIB"');
  end if;
  if r.permission_expires_at <= now() or r.permission_revoked_at is not null then raise exception 'Izin sudah habis atau dicabut'; end if;
  update public.agent_configs set status = 'live', live_started_at = now() where id = p_agent;
  insert into public.agent_events (agent_id, user_id, kind, message)
  values (p_agent, r.user_id, 'live_started', 'Agent live di ' || r.network || '. Belum ada dana sungguhan.');
end $$;
