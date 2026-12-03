/**
 * Matematika DLMM (Meteora), versi floating point untuk simulasi & keputusan.
 *
 * Harga dibagi ke "bin". Harga bin (per lamport) = (1 + binStep/10000)^binId — sama dengan
 * getPriceOfBinByBinId di SDK. Harga "manusia" (USDC per SOL) = harga lamport x 10^(desimalX - desimalY).
 *
 * Di dalam satu bin harganya tetap (constant sum). Bin di bawah harga aktif hanya berisi token Y (USDC),
 * bin di atasnya hanya berisi token X (SOL). Bin aktif berisi keduanya.
 */
import type { Shape } from '../core/presets.ts';
import type { PoolSpec } from './config.ts';

const decShift = (pool: PoolSpec) => Math.pow(10, pool.tokenX.decimals - pool.tokenY.decimals);

export const binPrice = (binId: number, pool: PoolSpec) => Math.pow(1 + pool.binStep / 10_000, binId) * decShift(pool);

export const binIdFromPrice = (price: number, pool: PoolSpec) =>
  Math.floor(Math.log(price / decShift(pool)) / Math.log(1 + pool.binStep / 10_000));

/** Berapa bin untuk range ±halfWidthPct, dibatasi aturan program (maks 1.400 bin). */
export function binsForWidth(halfWidthPct: number, pool: PoolSpec, maxBins = 1400): number {
  const perSide = Math.ceil(Math.log(1 + halfWidthPct / 100) / Math.log(1 + pool.binStep / 10_000));
  return Math.max(3, Math.min(maxBins, perSide * 2 + 1));
}

/** Bobot likuiditas per bin sesuai bentuk strategi (Spot / Curve / Bid-Ask), dinormalisasi jumlahnya = 1. */
export function shapeWeights(shape: Shape, lower: number, upper: number, active: number): Map<number, number> {
  const w = new Map<number, number>();
  const n = upper - lower + 1;
  const sigma = Math.max(1, n / 5);
  for (let i = lower; i <= upper; i++) {
    const d = Math.abs(i - active);
    const v = shape === 'spot' ? 1 : shape === 'curve' ? Math.exp(-(d * d) / (2 * sigma * sigma)) : d + 1;
    w.set(i, v);
  }
  const sum = [...w.values()].reduce((a, b) => a + b, 0);
  for (const [k, v] of w) w.set(k, v / sum);
  return w;
}
