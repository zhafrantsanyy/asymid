import type { Tier } from './types';

export const TIERS: Record<Tier, { name: string; rank: number; price: string; perks: string[]; agent: string }> = {
  free: { name: 'Gratis', rank: 0, price: 'Rp 0', perks: ['Preview 2 pelajaran L0', 'Kalkulator IL', 'Newsletter mingguan'], agent: 'Tidak' },
  circle: { name: 'Circle', rank: 1, price: 'Rp 249rb/bln', perks: ['Semua isi Gratis', 'Komunitas & office hour', 'Lab Pro: simulator & copilot'], agent: 'Tidak' },
  academy: { name: 'Academy', rank: 2, price: 'Rp 7,5jt/batch', perks: ['LP Mastery 12 minggu', 'Live review, tugas, sertifikat', 'Circle & Lab Pro selama batch'], agent: 'Agent Lite setelah lulus L3' },
  private: { name: 'Private', rank: 3, price: 'Rp 25jt', perks: ['Semua isi Academy', '6 sesi 1:1 dengan mentor', 'Review strategi pribadi'], agent: 'Agent Pro setelah lulus L3' },
};

export const AGENT_LIMITS: Record<Tier, { positions: number; capital: number; name: string }> = {
  free: { positions: 0, capital: 0, name: '-' },
  circle: { positions: 0, capital: 0, name: '-' },
  academy: { positions: 1, capital: 5000, name: 'Agent Lite' },
  private: { positions: 5, capital: 50000, name: 'Agent Pro' },
};

/** Must match private.current_disclosures_version() in the database. */
export const DISCLOSURES_VERSION = 'v1-2026-11';

export const rank = (t: Tier) => TIERS[t].rank;
