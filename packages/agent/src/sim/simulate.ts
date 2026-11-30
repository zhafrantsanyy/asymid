/**
 * Simulasi penuh: jalankan AgentEngine di atas jalur harga buatan, dengan PaperExecutor.
 * Semua transaksi tetap disusun sebagai calldata sungguhan dan diperiksa policy,
 * jadi simulasi ini juga menguji bahwa Agent tidak pernah butuh izin di luar whitelist.
 *
 * Model fee (perkiraan kasar, nanti dikalibrasi dengan data pool asli):
 *   fee per langkah = nilai likuiditas x APR fee full-range x capital efficiency range x dt, hanya saat in-range.
 */
import { CHAINS, UNISWAP_V3_BASE_SEPOLIA, type PoolSpec } from '../config.ts';
import { AgentEngine, MemorySink } from '../engine.ts';
import { PaperExecutor } from '../executor.ts';
import { buildPermission } from '../policy.ts';
import { inRange, liquidityValue, metrics } from '../position.ts';
import type { AgentConfig } from '../types.ts';
import { capitalEfficiency } from '../v3math.ts';
import { pricePath } from './market.ts';

export interface SimOptions {
  config: AgentConfig;
  pool: PoolSpec;
  days: number;
  startPrice: number;
  seed: number;
  stepMinutes?: number;
  snapshotEveryMinutes?: number;
  annualDrift?: number;
  /** override path harga (mis. replay data historis). */
  prices?: number[];
  start?: Date;
}

export interface SimReport {
  finalPrice: number;
  finalValueUsd: number;
  hodlValueUsd: number;
  feesUsd: number;
  costsUsd: number;
  rebalances: number;
  compounds: number;
  blockedTx: number;
  timeInRangePct: number;
  stopped: boolean;
  pnlPct: number;
  netVsHodlPct: number;
  sink: MemorySink;
  executorCalls: number;
}

export async function simulate(o: SimOptions): Promise<SimReport> {
  const step = o.stepMinutes ?? 5;
  const snapEvery = o.snapshotEveryMinutes ?? 60;
  const start = o.start ?? new Date('2026-12-01T00:00:00Z');
  const prices = o.prices ?? pricePath({ start: o.startPrice, annualVol: o.pool.annualVol, annualDrift: o.annualDrift, days: o.days, stepMinutes: step, seed: o.seed });

  const sink = new MemorySink();
  const executor = new PaperExecutor(CHAINS.baseSepolia.id);
  const permission = buildPermission({
    chainId: CHAINS.baseSepolia.id, account: o.config.wallet_address,
    sessionKey: '0x000000000000000000000000000000000000a5e1', protocol: UNISWAP_V3_BASE_SEPOLIA,
    pools: [o.pool], days: 90, maxSlippageBps: o.config.slippage_bps, now: start,
  });
  const engine = new AgentEngine({ config: o.config, pool: o.pool, permission, executor, sink });

  await engine.start(prices[0], start);
  const dtYears = step / (365 * 24 * 60);
  let inRangeSteps = 0;
  let finalPrice = prices[0];
  let steps = 0;

  for (let i = 1; i < prices.length; i++) {
    const price = prices[i];
    finalPrice = price;
    steps = i;
    const now = new Date(start.getTime() + i * step * 60_000);
    const p = engine.position;
    if (p && !engine.stopped && inRange(p, price)) {
      const fee = liquidityValue(p, price) * o.pool.baseFeeAprFullRange * capitalEfficiency(p.range.lower, p.range.upper) * dtYears;
      p.uncollectedFeesUsd += fee;
      p.lifetimeFeesUsd += fee;
      inRangeSteps++;
    }
    await engine.tick(price, now, { subscriptionActive: true });
    if ((i * step) % snapEvery === 0) await engine.snapshot(price, now);
    if (engine.stopped) break;
  }

  const p = engine.position!;
  const m = metrics(p, finalPrice);
  const finalValue = engine.stopped && engine.exitedValueUsd !== null ? engine.exitedValueUsd : m.positionValueUsd;
  const hodl = p.hodl.amount0 * finalPrice + p.hodl.amount1;
  const count = (k: string) => sink.events.filter((e) => e.kind === k).length;

  return {
    finalPrice, finalValueUsd: finalValue, hodlValueUsd: hodl,
    feesUsd: p.lifetimeFeesUsd, costsUsd: p.lifetimeCostsUsd,
    rebalances: count('rebalanced'), compounds: count('compounded'),
    blockedTx: sink.events.filter((e) => e.data.blocked).length,
    timeInRangePct: steps ? (inRangeSteps / steps) * 100 : 0,
    stopped: engine.stopped,
    pnlPct: ((finalValue - o.config.capital_cap_usd) / o.config.capital_cap_usd) * 100,
    netVsHodlPct: ((finalValue - hodl) / hodl) * 100,
    sink, executorCalls: executor.log.length,
  };
}
