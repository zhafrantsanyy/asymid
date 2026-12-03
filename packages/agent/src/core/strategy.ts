/**
 * Otak Agent: fungsi murni yang memutuskan apa yang dilakukan pada satu putaran pemantauan.
 * Tidak tahu soal chain/DEX; adapter (dlmm/) yang menghitung "di luar range", nilai posisi, dll.
 */
import type { AgentConfig } from './types.ts';

export type Decision =
  | { kind: 'hold'; reason: string }
  | { kind: 'rebalance'; reason: string }
  | { kind: 'compound'; reason: string; feesUsd: number }
  | { kind: 'stop'; reason: string }
  | { kind: 'alert'; reason: string }
  | { kind: 'pause'; reason: string };

export interface PositionView {
  now: Date;
  price: number;
  rangeLower: number;
  rangeUpper: number;
  outside: boolean;
  nearEdge: boolean;
  outOfRangeSince: Date | null;
  rebalanceTimes: Date[];
  totalValueUsd: number;
  initialCapitalUsd: number;
  uncollectedFeesUsd: number;
}

export interface Guards {
  /** izin keeper masih berlaku dan belum dicabut. */
  permissionValid: boolean;
  /** langganan aktif (biaya flat, bukan performance fee). */
  subscriptionActive: boolean;
  dwellMinutes: number;
  compoundThresholdUsd: number;
}

const WEEK_MS = 7 * 24 * 3600 * 1000;
const fmt = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 2 });

export function rebalancesThisWeek(times: Date[], now: Date): number {
  return times.filter((t) => now.getTime() - t.getTime() < WEEK_MS).length;
}

export function decide(cfg: AgentConfig, v: PositionView, g: Guards): Decision {
  // 1. Tanpa izin atau langganan, Agent tidak menyentuh apa pun. Dana tetap di brankas member.
  if (!g.permissionValid) return { kind: 'pause', reason: 'Izin Agent habis atau dicabut. Agent berhenti; dana tetap di brankas kamu.' };
  if (!g.subscriptionActive) return { kind: 'pause', reason: 'Langganan tidak aktif. Agent berhenti; dana tetap di brankas kamu.' };

  // 2. Batas rugi.
  const drawdownPct = ((v.initialCapitalUsd - v.totalValueUsd) / v.initialCapitalUsd) * 100;
  if (drawdownPct >= cfg.auto_stop_loss_pct) {
    return { kind: 'stop', reason: `Nilai turun ${fmt(drawdownPct)}% dari modal (batas ${cfg.auto_stop_loss_pct}%). Likuiditas ditarik ke brankas kamu.` };
  }

  // 3. Rebalance.
  const range = `${fmt(v.rangeLower)}–${fmt(v.rangeUpper)}`;
  if (cfg.rebalance_trigger === 'notify_only') {
    if (v.outside) return { kind: 'alert', reason: `Harga ${fmt(v.price)} keluar range ${range}. Mode notifikasi saja.` };
  } else if (v.outside || (cfg.rebalance_trigger === 'near_edge' && v.nearEdge)) {
    const dwellOk = !v.outside || (v.outOfRangeSince !== null && v.now.getTime() - v.outOfRangeSince.getTime() >= g.dwellMinutes * 60_000);
    if (!dwellOk) return { kind: 'hold', reason: 'Harga baru keluar range. Tunggu sebentar supaya tidak bolak-balik.' };
    if (rebalancesThisWeek(v.rebalanceTimes, v.now) >= cfg.max_rebalances_per_week) {
      return { kind: 'alert', reason: `Harga keluar range, tapi jatah rebalance minggu ini (${cfg.max_rebalances_per_week}x) sudah habis.` };
    }
    return { kind: 'rebalance', reason: `Harga ${fmt(v.price)} ${v.outside ? 'keluar' : 'mendekati tepi'} range ${range}. Range dipindah ke sekitar harga sekarang.` };
  }

  // 4. Compound fee.
  if (!v.outside && v.uncollectedFeesUsd >= g.compoundThresholdUsd) {
    return { kind: 'compound', feesUsd: v.uncollectedFeesUsd, reason: `Fee terkumpul $${fmt(v.uncollectedFeesUsd)}. Dimasukkan lagi ke posisi.` };
  }

  return { kind: 'hold', reason: v.outside ? 'Di luar range, menunggu.' : 'Di dalam range.' };
}
