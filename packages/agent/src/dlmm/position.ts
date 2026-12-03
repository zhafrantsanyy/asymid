/**
 * Model satu posisi DLMM untuk simulasi dan keputusan.
 *
 * Setiap bin menyimpan "likuiditas" L (dalam USDC pada harga bin itu). L tidak berubah saat harga lewat:
 * bin hanya bertukar isi antara SOL dan USDC pada harga binnya sendiri (constant sum).
 *   bin < aktif  -> semua USDC   (USDC = L)
 *   bin > aktif  -> semua SOL    (SOL  = L / harga bin)
 *   bin aktif    -> campuran, tergantung posisi harga di dalam bin
 */
import type { Shape } from '../core/presets.ts';
import type { PoolSpec } from './config.ts';
import { binIdFromPrice, binPrice, binsForWidth, shapeWeights } from './math.ts';

export interface DlmmPosition {
  lower: number;
  upper: number;
  shape: Shape;
  /** likuiditas per bin (USDC pada harga bin). */
  bins: Map<number, number>;
  uncollectedFeesUsd: number;
  lifetimeFeesUsd: number;
  lifetimeCostsUsd: number;
  initialCapitalUsd: number;
  /** jumlah token saat dibuka, sebagai pembanding "simpan saja" (HODL). */
  hodl: { x: number; y: number };
  outOfRangeSince: Date | null;
  rebalanceTimes: Date[];
  openedAt: Date;
  /** bin aktif terakhir yang dilihat, untuk menghitung bin yang dilewati harga. */
  lastActive: number;
}

export function activeBin(price: number, pool: PoolSpec) { return binIdFromPrice(price, pool); }

/** Posisi harga di dalam bin aktif, 0..1. */
function fracInBin(price: number, active: number, pool: PoolSpec) {
  const lo = binPrice(active, pool), hi = binPrice(active + 1, pool);
  return Math.min(1, Math.max(0, (price - lo) / (hi - lo)));
}

export function rangeAround(price: number, halfWidthPct: number, pool: PoolSpec) {
  const a = activeBin(price, pool);
  const n = binsForWidth(halfWidthPct, pool);
  const lower = a - Math.floor(n / 2);
  return { lower, upper: lower + n - 1, active: a };
}

export function amounts(p: DlmmPosition, price: number, pool: PoolSpec) {
  const a = activeBin(price, pool);
  const f = fracInBin(price, a, pool);
  let x = 0, y = 0;
  for (const [i, L] of p.bins) {
    if (i < a) y += L;
    else if (i > a) x += L / binPrice(i, pool);
    else { x += (L * (1 - f)) / binPrice(i, pool); y += L * f; }
  }
  return { x, y };
}

export function liquidityValue(p: DlmmPosition, price: number, pool: PoolSpec): number {
  const { x, y } = amounts(p, price, pool);
  return x * price + y;
}

export const inRange = (p: DlmmPosition, price: number, pool: PoolSpec) => {
  const a = activeBin(price, pool);
  return a >= p.lower && a <= p.upper;
};

/**
 * Sebar nilai `valueUsd` ke bin-bin range baru sesuai bentuk strategi, sehingga nilai posisi
 * pada harga sekarang tepat = valueUsd (bin berisi SOL dinilai pada harga sekarang, bukan harga binnya).
 */
export function distribute(valueUsd: number, lower: number, upper: number, shape: Shape, price: number, pool: PoolSpec): Map<number, number> {
  const active = activeBin(price, pool);
  const f = fracInBin(price, active, pool);
  const w = shapeWeights(shape, lower, upper, active);
  const bins = new Map<number, number>();
  for (const [i, wi] of w) {
    const v = valueUsd * wi;
    const pi = binPrice(i, pool);
    if (i < active) bins.set(i, v);
    else if (i > active) bins.set(i, (v * pi) / price);
    else bins.set(i, v / (((1 - f) * price) / pi + f));
  }
  return bins;
}

export function openPosition(capitalUsd: number, price: number, halfWidthPct: number, shape: Shape, pool: PoolSpec, at: Date): DlmmPosition {
  const r = rangeAround(price, halfWidthPct, pool);
  const p: DlmmPosition = {
    lower: r.lower, upper: r.upper, shape,
    bins: distribute(capitalUsd, r.lower, r.upper, shape, price, pool),
    uncollectedFeesUsd: 0, lifetimeFeesUsd: 0, lifetimeCostsUsd: 0,
    initialCapitalUsd: capitalUsd, hodl: { x: 0, y: 0 },
    outOfRangeSince: null, rebalanceTimes: [], openedAt: at, lastActive: r.active,
  };
  p.hodl = amounts(p, price, pool);
  return p;
}

export const hodlValue = (p: DlmmPosition, price: number) => p.hodl.x * price + p.hodl.y;

/** Ringkasan kinerja dalam bentuk yang sama dengan tabel agent_snapshots. */
export function metrics(p: DlmmPosition, price: number, pool: PoolSpec) {
  const lpValue = liquidityValue(p, price, pool);
  const total = lpValue + p.uncollectedFeesUsd;
  const hodl = hodlValue(p, price);
  const compounded = p.lifetimeFeesUsd - p.uncollectedFeesUsd;
  return {
    inRange: inRange(p, price, pool),
    rangeLowerPrice: binPrice(p.lower, pool),
    rangeUpperPrice: binPrice(p.upper + 1, pool),
    positionValueUsd: total,
    feesUsd: p.lifetimeFeesUsd,
    /** IL perkiraan: nilai likuiditas tanpa fee yang sudah di-compound, ditambah biaya, dibanding HODL. */
    ilUsd: lpValue - compounded + p.lifetimeCostsUsd - hodl,
    netVsHodlPct: hodl > 0 ? ((total - hodl) / hodl) * 100 : 0,
    hodlUsd: hodl,
  };
}
