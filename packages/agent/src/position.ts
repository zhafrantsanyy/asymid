import { TICK_SPACING, type PoolSpec } from './config.ts';
import { amountsForLiquidity, liquidityForValue, rangeAround, type Range } from './v3math.ts';

/** Keadaan satu posisi LP yang dikelola Agent (semua nilai dalam USD / token1). */
export interface PositionState {
  range: Range;
  liquidity: number;
  /** fee yang sudah terkumpul di posisi tapi belum ditarik/di-compound. */
  uncollectedFeesUsd: number;
  /** total fee sepanjang umur Agent (termasuk yang sudah di-compound). */
  lifetimeFeesUsd: number;
  /** total biaya: gas + swap fee + slippage dari semua rebalance/compound. */
  lifetimeCostsUsd: number;
  /** modal awal, untuk stop-loss. */
  initialCapitalUsd: number;
  /** jumlah token kalau modal awal cuma di-hold (pembanding HODL). */
  hodl: { amount0: number; amount1: number };
  outOfRangeSince: Date | null;
  rebalanceTimes: Date[];
  openedAt: Date;
}

export function rangeForPool(pool: PoolSpec, price: number, halfWidthPct: number) {
  return rangeAround(price, halfWidthPct, TICK_SPACING[pool.feeBps] ?? 60, pool.token1.decimals - pool.token0.decimals);
}

export function openPosition(capitalUsd: number, price: number, halfWidthPct: number, pool: PoolSpec, at: Date): PositionState {
  const range = rangeForPool(pool, price, halfWidthPct);
  const liquidity = liquidityForValue(capitalUsd, price, range.lower, range.upper);
  const hodl = amountsForLiquidity(liquidity, price, range.lower, range.upper);
  return {
    range, liquidity, uncollectedFeesUsd: 0, lifetimeFeesUsd: 0, lifetimeCostsUsd: 0,
    initialCapitalUsd: capitalUsd, hodl, outOfRangeSince: null, rebalanceTimes: [], openedAt: at,
  };
}

export const inRange = (p: PositionState, price: number) => price >= p.range.lower && price < p.range.upper;

/** Nilai likuiditas saja (tanpa fee yang belum ditarik). */
export function liquidityValue(p: PositionState, price: number): number {
  const { amount0, amount1 } = amountsForLiquidity(p.liquidity, price, p.range.lower, p.range.upper);
  return amount0 * price + amount1;
}

export const hodlValue = (p: PositionState, price: number) => p.hodl.amount0 * price + p.hodl.amount1;

/** Ringkasan kinerja dalam bentuk yang sama dengan tabel agent_snapshots. */
export function metrics(p: PositionState, price: number) {
  const lpValue = liquidityValue(p, price);
  const total = lpValue + p.uncollectedFeesUsd;
  const hodl = hodlValue(p, price);
  return {
    inRange: inRange(p, price),
    positionValueUsd: total,
    feesUsd: p.lifetimeFeesUsd,
    /**
     * IL perkiraan: nilai likuiditas dikurangi fee yang sudah di-compound, ditambah biaya yang sudah dibayar,
     * dibanding HODL. Negatif = kalah dari sekadar hold.
     */
    ilUsd: lpValue - (p.lifetimeFeesUsd - p.uncollectedFeesUsd) + p.lifetimeCostsUsd - hodl,
    netVsHodlPct: hodl > 0 ? ((total - hodl) / hodl) * 100 : 0,
    pnlPct: ((total - p.initialCapitalUsd) / p.initialCapitalUsd) * 100,
  };
}
