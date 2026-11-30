/**
 * Otak Agent: fungsi murni yang memutuskan apa yang dilakukan pada satu "tick" pemantauan.
 * Tidak menyentuh jaringan. Mudah dites dan dipakai sama persis di simulasi maupun testnet.
 */
import { ENGINE_DEFAULTS } from './config.ts';
import { inRange, liquidityValue, type PositionState } from './position.ts';
import type { AgentConfig } from './types.ts';

export type Decision =
  | { kind: 'hold'; reason: string }
  | { kind: 'rebalance'; reason: string }
  | { kind: 'compound'; reason: string; feesUsd: number }
  | { kind: 'stop'; reason: string }
  | { kind: 'alert'; reason: string }
  | { kind: 'pause'; reason: string };

export interface TickContext {
  now: Date;
  price: number;
  /** izin sesi masih berlaku dan belum dicabut. */
  permissionValid: boolean;
  /** langganan Agent aktif (biaya flat, bukan performance fee). */
  subscriptionActive: boolean;
  gasUsdPerAction?: number;
}

const WEEK_MS = 7 * 24 * 3600 * 1000;

export function rebalancesThisWeek(p: PositionState, now: Date): number {
  return p.rebalanceTimes.filter((t) => now.getTime() - t.getTime() < WEEK_MS).length;
}

function nearEdge(p: PositionState, price: number): boolean {
  const { lower, upper } = p.range;
  const band = (upper - lower) * ENGINE_DEFAULTS.nearEdgeFraction;
  return price < lower + band || price > upper - band;
}

const fmt = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });

export function compoundThresholdUsd(gasUsdPerAction: number = ENGINE_DEFAULTS.gasUsdPerAction): number {
  // compound = 2 aksi (collect + increaseLiquidity)
  return Math.max(ENGINE_DEFAULTS.compoundMinUsd, gasUsdPerAction * 2 * ENGINE_DEFAULTS.compoundGasMultiple);
}

export function decide(cfg: AgentConfig, p: PositionState, ctx: TickContext): Decision {
  // 1. Tanpa izin atau langganan, Agent tidak menyentuh apa pun. Dana tetap di wallet member.
  if (!ctx.permissionValid) {
    return { kind: 'pause', reason: 'Izin sesi habis atau dicabut. Agent berhenti mengelola; posisi tetap di wallet kamu.' };
  }
  if (!ctx.subscriptionActive) {
    return { kind: 'pause', reason: 'Langganan Agent tidak aktif. Agent berhenti mengelola; posisi tetap di wallet kamu.' };
  }

  // 2. Stop-loss: total nilai (likuiditas + fee) turun melewati batas dari modal awal.
  const total = liquidityValue(p, ctx.price) + p.uncollectedFeesUsd;
  const drawdownPct = ((p.initialCapitalUsd - total) / p.initialCapitalUsd) * 100;
  if (drawdownPct >= cfg.auto_stop_loss_pct) {
    return {
      kind: 'stop',
      reason: `Nilai turun ${fmt(drawdownPct)}% dari modal awal (batas ${cfg.auto_stop_loss_pct}%). Likuiditas ditarik ke wallet kamu.`,
    };
  }

  // 3. Rebalance kalau harga keluar range (atau mendekati tepi, sesuai pilihan member).
  const outside = !inRange(p, ctx.price);

  if (cfg.rebalance_trigger === 'notify_only') {
    if (outside) {
      return { kind: 'alert', reason: `Harga ${fmt(ctx.price)} di luar range ${fmt(p.range.lower)}–${fmt(p.range.upper)}. Mode notifikasi saja, tidak ada aksi.` };
    }
  } else {
    const wantsRebalance = outside || (cfg.rebalance_trigger === 'near_edge' && nearEdge(p, ctx.price));
    if (wantsRebalance) {
      const dwellOk = !outside || (p.outOfRangeSince !== null &&
        ctx.now.getTime() - p.outOfRangeSince.getTime() >= ENGINE_DEFAULTS.outOfRangeDwellMinutes * 60_000);
      if (!dwellOk) return { kind: 'hold', reason: 'Harga baru keluar range. Tunggu sebentar supaya tidak rebalance bolak-balik.' };
      if (rebalancesThisWeek(p, ctx.now) >= cfg.max_rebalances_per_week) {
        return { kind: 'alert', reason: `Harga di luar range, tapi jatah rebalance minggu ini (${cfg.max_rebalances_per_week}x) sudah habis.` };
      }
      return {
        kind: 'rebalance',
        reason: `Harga ${fmt(ctx.price)} ${outside ? 'keluar' : 'mendekati tepi'} range ${fmt(p.range.lower)}–${fmt(p.range.upper)}. Pindahkan range ke sekitar harga sekarang.`,
      };
    }
  }

  // 4. Compound fee kalau sudah cukup besar dibanding biaya gas.
  if (!outside && p.uncollectedFeesUsd >= compoundThresholdUsd(ctx.gasUsdPerAction)) {
    return { kind: 'compound', feesUsd: p.uncollectedFeesUsd, reason: `Fee terkumpul $${fmt(p.uncollectedFeesUsd)}. Tambahkan kembali ke posisi.` };
  }

  return { kind: 'hold', reason: outside ? 'Di luar range, menunggu.' : 'Di dalam range.' };
}
