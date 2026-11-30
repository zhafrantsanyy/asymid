/**
 * Bentuk data yang sama dengan tabel Supabase `agent_configs`, `agent_events`, `agent_snapshots`
 * (lihat apps/platform/supabase/migrations). Kolom memakai snake_case supaya baris DB bisa langsung dipakai.
 */
export type AgentStatus = 'draft' | 'simulating' | 'live' | 'stopped';
export type Preset = 'konservatif' | 'seimbang' | 'aktif';
export type RebalanceTrigger = 'out_of_range' | 'near_edge' | 'notify_only';

export interface AgentConfig {
  id: string;
  user_id: string;
  wallet_address: `0x${string}`;
  preset: Preset;
  capital_cap_usd: number;
  /** setengah lebar range dalam persen: 10 berarti harga -10% s/d +10%. */
  range_width_pct: number;
  rebalance_trigger: RebalanceTrigger;
  max_rebalances_per_week: number;
  auto_stop_loss_pct: number;
  slippage_bps: number;
  status: AgentStatus;
  permission_expires_at: string | null;
  permission_revoked_at: string | null;
}

export type EventKind = 'opened' | 'rebalanced' | 'compounded' | 'stopped' | 'alert' | 'paused';

export interface AgentEvent {
  agent_id: string;
  user_id: string;
  kind: EventKind;
  message: string;
  data: Record<string, unknown>;
  at: Date;
}

export interface AgentSnapshot {
  agent_id: string;
  user_id: string;
  captured_at: Date;
  is_simulated: boolean;
  price: number;
  range_lower: number;
  range_upper: number;
  in_range: boolean;
  position_value_usd: number;
  fees_usd: number;
  il_usd: number;
  net_vs_hodl_pct: number;
}
