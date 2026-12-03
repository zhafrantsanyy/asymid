/**
 * Simulasi penuh: AgentEngine di atas jalur harga buatan, dengan PaperExecutor.
 * Setiap aksi tetap disusun sebagai panggilan keeper -> DLMM dan diperiksa izin brankas,
 * jadi simulasi ini sekaligus menguji bahwa Agent tidak pernah butuh izin di luar whitelist.
 *
 * Model fee (perkiraan kasar, dikalibrasi nanti dengan data pool asli):
 *  1. Harga melewati bin  -> likuiditas bin itu ditukar trader, kita dapat fee pool atas nilainya.
 *  2. Trading bolak-balik -> likuiditas bin aktif berputar `activeBinTurnoverPerYear` kali per tahun.
 */
import type { AgentConfig } from '../core/types.ts';
import type { PoolSpec } from '../dlmm/config.ts';
import { activeBin, metrics } from '../dlmm/position.ts';
import { AgentEngine, MemorySink } from '../engine.ts';
import { PaperExecutor } from '../executor.ts';
import type { VaultAccounts } from '../vault/plan.ts';
import type { VaultState } from '../vault/policy.ts';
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

/** Akun-akun palsu tapi konsisten untuk simulasi. */
export function simAccounts(member: string): { vault: VaultState; accounts: VaultAccounts } {
  const pk = (s: string) => `sim${s}`.padEnd(44, '1');
  const accounts: VaultAccounts = {
    vault: pk('Vault'), member, keeper: pk('Keeper'), vaultTokenX: pk('VaultSol'), vaultTokenY: pk('VaultUsdc'),
    lbPair: pk('SolUsdcPair'), position: pk('Position'),
    pool: { reserveX: pk('ResX'), reserveY: pk('ResY'), mintX: pk('MintX'), mintY: pk('MintY'), oracle: pk('Oracle'), tokenProgram: pk('Token'), memo: pk('Memo'), eventAuthority: pk('Event'), system: '11111111111111111111111111111111' },
  };
  const vault: VaultState = {
    vault: accounts.vault, member, keeper: accounts.keeper,
    keeperExpiresAt: new Date('2100-01-01'), revokedAt: null, allowedPairs: [accounts.lbPair],
  };
  return { vault, accounts };
}

export async function simulate(o: SimOptions): Promise<SimReport> {
  const step = o.stepMinutes ?? 5;
  const snapEvery = o.snapshotEveryMinutes ?? 60;
  const start = o.start ?? new Date('2026-12-01T00:00:00Z');
  const prices = o.prices ?? pricePath({ start: o.startPrice, annualVol: o.pool.annualVol, annualDrift: o.annualDrift, days: o.days, stepMinutes: step, seed: o.seed });
  const fee = (o.pool.baseFeeBps / 10_000) * o.pool.feeCaptureRatio;
  const dtYears = step / (365 * 24 * 60);

  const sink = new MemorySink();
  const executor = new PaperExecutor();
  const { vault, accounts } = simAccounts(o.config.wallet_address);
  const engine = new AgentEngine({ config: o.config, pool: o.pool, vault, accounts, executor, sink });
  await engine.start(prices[0], start);

  let inRangeSteps = 0, steps = 0, finalPrice = prices[0];
  for (let i = 1; i < prices.length; i++) {
    const price = prices[i];
    finalPrice = price; steps = i;
    const now = new Date(start.getTime() + i * step * 60_000);
    const p = engine.position;
    if (p && !engine.stopped) {
      const a = activeBin(price, o.pool);
      // 1. fee dari bin yang dilewati harga
      const lo = Math.min(a, p.lastActive), hi = Math.max(a, p.lastActive);
      let earned = 0;
      if (a !== p.lastActive) for (let b = lo; b <= hi; b++) earned += (p.bins.get(b) ?? 0) * fee;
      // 2. fee dari trading bolak-balik di bin aktif
      const La = p.bins.get(a);
      if (La) { earned += La * o.pool.activeBinTurnoverPerYear * fee * dtYears; inRangeSteps++; }
      p.lastActive = a;
      p.uncollectedFeesUsd += earned;
      p.lifetimeFeesUsd += earned;
    }
    await engine.tick(price, now, { subscriptionActive: true });
    if ((i * step) % snapEvery === 0) await engine.snapshot(price, now);
    if (engine.stopped) break;
  }

  const p = engine.position!;
  const m = metrics(p, finalPrice, o.pool);
  const finalValue = engine.stopped && engine.exitedValueUsd !== null ? engine.exitedValueUsd : m.positionValueUsd;
  const count = (k: string) => sink.events.filter((e) => e.kind === k).length;
  return {
    finalPrice, finalValueUsd: finalValue, hodlValueUsd: m.hodlUsd,
    feesUsd: p.lifetimeFeesUsd, costsUsd: p.lifetimeCostsUsd,
    rebalances: count('rebalanced'), compounds: count('compounded'),
    blockedTx: sink.events.filter((e) => e.data.blocked).length,
    timeInRangePct: steps ? (inRangeSteps / steps) * 100 : 0,
    stopped: engine.stopped,
    pnlPct: ((finalValue - o.config.capital_cap_usd) / o.config.capital_cap_usd) * 100,
    netVsHodlPct: ((finalValue - m.hodlUsd) / m.hodlUsd) * 100,
    sink, executorCalls: executor.log.length,
  };
}
