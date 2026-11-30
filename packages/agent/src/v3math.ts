/**
 * Matematika concentrated liquidity (Uniswap v3), versi floating point.
 * Cukup akurat untuk simulasi & keputusan. Transaksi on-chain nanti tetap memakai
 * angka integer dari kontrak (amountMin dihitung dari sini lalu dipotong slippage).
 *
 * Harga = jumlah token1 per 1 token0 (mis. USDC per ETH).
 */
const LOG_BASE = Math.log(1.0001);

export const priceToTick = (price: number) => Math.floor(Math.log(price) / LOG_BASE);
export const tickToPrice = (tick: number) => Math.pow(1.0001, tick);

/** Bulatkan tick ke kelipatan tick spacing pool. */
export function alignTick(tick: number, spacing: number, mode: 'down' | 'up'): number {
  const q = tick / spacing;
  return (mode === 'down' ? Math.floor(q) : Math.ceil(q)) * spacing;
}

export interface Range { tickLower: number; tickUpper: number; lower: number; upper: number }

/**
 * Range di sekitar harga: ±halfWidthPct, disejajarkan ke tick spacing.
 * `decimalsShift` = desimal token1 - desimal token0 (USDC 6 - WETH 18 = -12), supaya tick
 * sama dengan tick on-chain. `lower`/`upper` tetap dalam harga "manusia" (mis. 3.000 USDC per ETH).
 */
export function rangeAround(price: number, halfWidthPct: number, spacing: number, decimalsShift = 0): Range {
  const k = Math.pow(10, decimalsShift);
  const tickLower = alignTick(priceToTick(price * k * (1 - halfWidthPct / 100)), spacing, 'down');
  let tickUpper = alignTick(priceToTick(price * k * (1 + halfWidthPct / 100)), spacing, 'up');
  if (tickUpper <= tickLower) tickUpper = tickLower + spacing;
  return { tickLower, tickUpper, lower: tickToPrice(tickLower) / k, upper: tickToPrice(tickUpper) / k };
}

/** Jumlah token0 & token1 untuk likuiditas L pada harga tertentu. */
export function amountsForLiquidity(L: number, price: number, lower: number, upper: number) {
  const sp = Math.sqrt(price), sa = Math.sqrt(lower), sb = Math.sqrt(upper);
  if (price <= lower) return { amount0: L * (1 / sa - 1 / sb), amount1: 0 };
  if (price >= upper) return { amount0: 0, amount1: L * (sb - sa) };
  return { amount0: L * (1 / sp - 1 / sb), amount1: L * (sp - sa) };
}

/** Nilai posisi (dalam token1) per 1 unit likuiditas. */
export function valuePerLiquidity(price: number, lower: number, upper: number): number {
  const { amount0, amount1 } = amountsForLiquidity(1, price, lower, upper);
  return amount0 * price + amount1;
}

/** Likuiditas yang bisa dibuat dari modal (dalam token1) bila dibagi dengan rasio ideal. */
export function liquidityForValue(value: number, price: number, lower: number, upper: number): number {
  const v = valuePerLiquidity(price, lower, upper);
  return v > 0 ? value / v : 0;
}

/**
 * Seberapa "terkonsentrasi" modal dibanding full-range (capital efficiency).
 * Range ±10% kira-kira 20x lebih efisien dari full range, jadi fee per dolar juga ~20x saat harga di dalam range.
 */
export function capitalEfficiency(lower: number, upper: number): number {
  const r = Math.sqrt(Math.sqrt(lower / upper));
  return Math.min(1 / (1 - r), 4000);
}
