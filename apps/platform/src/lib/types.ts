export type Tier = 'free' | 'circle' | 'academy' | 'private';
export type Role = 'member' | 'mentor' | 'admin';
export type LessonKind = 'video' | 'practice' | 'quiz' | 'live';
export type AgentStatus = 'draft' | 'simulating' | 'live' | 'stopped';

export interface Dashboard {
  full_name: string | null;
  tier: Tier;
  role: Role;
  period_end: string | null;
  cohort: { name: string; starts_on: string; ends_on: string; week: number; weeks_total: number } | null;
  progress: { done: number; total: number };
  next_lesson: { id: string; title: string; kind: LessonKind; duration_min: number; level_code: string; level_title: string } | null;
  agent: { eligible: boolean; status: AgentStatus | null; gate_progress: { done: number; total: number } };
  open_assignments: number;
  avg_quiz_score: number | null;
  next_event: { title: string; starts_at: string; kind: string } | null;
  streak_days: number;
}

export interface AgentConfig {
  id: string;
  label: string | null;
  wallet_address: string | null;
  pool_id: string | null;
  preset: 'konservatif' | 'seimbang' | 'aktif' | null;
  capital_cap_usd: number | null;
  range_width_pct: number;
  rebalance_trigger: 'out_of_range' | 'near_edge' | 'notify_only';
  max_rebalances_per_week: number;
  auto_stop_loss_pct: number;
  slippage_bps: number;
  status: AgentStatus;
  permission_grant_ref: string | null;
  permission_expires_at: string | null;
  permission_revoked_at: string | null;
  disclosures_version: string | null;
  simulation_started_at: string | null;
  live_started_at: string | null;
  stopped_at: string | null;
  stop_reason: string | null;
}

export interface AgentPool {
  id: string;
  pair: string;
  fee_bps: number;
  chain: string;
  dex: string;
  volatility: string;
}
