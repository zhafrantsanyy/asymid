'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { DISCLOSURES_VERSION } from '@/lib/tiers';

export interface Result { ok?: boolean; id?: string; error?: string }

const EDITABLE = ['label', 'wallet_address', 'pool_id', 'preset', 'capital_cap_usd', 'range_width_pct', 'rebalance_trigger',
  'max_rebalances_per_week', 'auto_stop_loss_pct', 'slippage_bps'] as const;
type Patch = Partial<Record<(typeof EDITABLE)[number], string | number | null>>;

function friendly(msg: string) {
  if (msg.includes('row-level security')) return 'Agent hanya untuk Academy/Private yang sudah lulus Ujian L3.';
  if (msg.includes('wallet_address')) return 'Alamat wallet tidak valid. Pakai alamat wallet Solana (32–44 karakter, tanpa 0x).';
  if (msg.includes('check constraint')) return 'Ada nilai di luar batas yang diizinkan.';
  return msg;
}

function done(r: { error: { message: string } | null }, id?: string): Result {
  if (r.error) return { error: friendly(r.error.message) };
  revalidatePath('/agent');
  revalidatePath('/beranda');
  return { ok: true, id };
}

export async function saveDraft(id: string | null, patch: Patch): Promise<Result> {
  const clean: Patch = {};
  for (const k of EDITABLE) if (k in patch) clean[k] = patch[k] ?? null;
  const supabase = await createClient();
  if (id) return done(await supabase.from('agent_configs').update(clean).eq('id', id), id);
  const { data, error } = await supabase.from('agent_configs').insert(clean).select('id').single();
  return done({ error }, data?.id);
}

export async function recordPermission(id: string, grantRef: string, days: number) {
  const supabase = await createClient();
  return done(await supabase.rpc('agent_record_permission', { p_agent: id, p_grant_ref: grantRef, p_days: days }));
}

export async function acceptDisclosures(id: string) {
  const supabase = await createClient();
  return done(await supabase.rpc('agent_accept_disclosures', { p_agent: id, p_version: DISCLOSURES_VERSION }));
}

export async function startSimulation(id: string) {
  const supabase = await createClient();
  return done(await supabase.rpc('agent_start_simulation', { p_agent: id }));
}

export async function goLive(id: string) {
  const supabase = await createClient();
  return done(await supabase.rpc('agent_go_live', { p_agent: id }));
}

export async function killAgent(id: string) {
  const supabase = await createClient();
  return done(await supabase.rpc('agent_kill', { p_agent: id, p_reason: 'kill switch oleh pengguna' }));
}

export async function markRevoked(id: string, txRef: string | null) {
  const supabase = await createClient();
  return done(await supabase.rpc('agent_mark_revoked', { p_agent: id, p_tx_ref: txRef ?? undefined }));
}

export async function deleteAgent(id: string) {
  const supabase = await createClient();
  return done(await supabase.from('agent_configs').delete().eq('id', id));
}
