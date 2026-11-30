/**
 * Loop inti Agent untuk satu posisi:
 *   pantau harga -> putuskan (strategy) -> susun transaksi (actions) -> periksa izin (policy)
 *   -> kirim (executor) -> catat event & snapshot.
 *
 * Pembukuan posisi di sini adalah pembukuan "paper" (simulasi). Saat testnet aktif, keadaan posisi
 * dibaca ulang dari chain setelah setiap transaksi, bukan dihitung sendiri.
 */
import { ENGINE_DEFAULTS, type PoolSpec } from './config.ts';
import { planCompound, planExit, planMint, planSwap, swapForRange, type Amounts } from './actions.ts';
import type { Executor } from './executor.ts';
import { isPermissionActive, validateCalls, type Call, type SessionPermission } from './policy.ts';
import { inRange, liquidityValue, metrics, openPosition, rangeForPool, type PositionState } from './position.ts';
import { decide, type Decision } from './strategy.ts';
import type { AgentConfig, AgentEvent, AgentSnapshot, EventKind } from './types.ts';
import { amountsForLiquidity, liquidityForValue } from './v3math.ts';

export interface Sink {
  event(e: AgentEvent): void | Promise<void>;
  snapshot(s: AgentSnapshot): void | Promise<void>;
}

export class MemorySink implements Sink {
  events: AgentEvent[] = [];
  snapshots: AgentSnapshot[] = [];
  event(e: AgentEvent) { this.events.push(e); }
  snapshot(s: AgentSnapshot) { this.snapshots.push(s); }
}

export interface EngineDeps {
  config: AgentConfig;
  pool: PoolSpec;
  permission: SessionPermission;
  executor: Executor;
  sink: Sink;
  gasUsdPerAction?: number;
  /** biaya price impact swap di luar fee pool (bps). */
  swapImpactBps?: number;
}

export class AgentEngine {
  position: PositionState | null = null;
  tokenId: bigint | null = null;
  stopped = false;
  /** nilai yang sudah dikembalikan ke wallet saat Agent berhenti. */
  exitedValueUsd: number | null = null;
  private nextTokenId = 1n;
  private readonly d: EngineDeps;

  constructor(deps: EngineDeps) { this.d = deps; }

  private get gas() { return this.d.gasUsdPerAction ?? ENGINE_DEFAULTS.gasUsdPerAction; }

  private async emit(kind: EventKind, message: string, at: Date, data: Record<string, unknown> = {}) {
    await this.d.sink.event({ agent_id: this.d.config.id, user_id: this.d.config.user_id, kind, message, data, at });
  }

  private owned(): Set<bigint> { return this.tokenId === null ? new Set() : new Set([this.tokenId]); }

  /** Periksa semua calls terhadap izin, lalu kirim. Kalau satu saja ditolak, tidak ada yang dikirim. */
  private async send(calls: Call[], label: string, now: Date): Promise<boolean> {
    const v = validateCalls(this.d.permission, calls, now, this.owned());
    if (!v.ok) {
      await this.emit('alert', `Transaksi "${label}" diblokir oleh izin: ${v.reason}. Tidak ada yang dikirim.`, now, { blocked: true });
      return false;
    }
    const r = await this.d.executor.execute(calls, label);
    return Boolean(r.ref);
  }

  private gasFor(calls: Call[]) {
    // approve murah; anggap biaya gas per aksi utama (mint/swap/collect/...)
    return calls.filter((c) => !c.data.startsWith('0x095ea7b3')).length * this.gas;
  }

  async start(price: number, now: Date): Promise<void> {
    const cfg = this.d.config;
    const pos = openPosition(cfg.capital_cap_usd, price, cfg.range_width_pct, this.d.pool, now);
    const calls = planMint(this.d.permission, this.d.pool, pos.range, pos.hodl, cfg.slippage_bps, now);
    if (!(await this.send(calls, 'buka posisi', now))) return;
    const gas = this.gasFor(calls);
    pos.liquidity = liquidityForValue(cfg.capital_cap_usd - gas, price, pos.range.lower, pos.range.upper);
    pos.lifetimeCostsUsd += gas;
    this.position = pos;
    this.tokenId = this.nextTokenId++;
    await this.emit('opened', `Posisi dibuka di range ${pos.range.lower.toFixed(2)}–${pos.range.upper.toFixed(2)}.`, now, { price, ticks: [pos.range.tickLower, pos.range.tickUpper] });
  }

  /** Satu putaran pemantauan. */
  async tick(price: number, now: Date, opts: { subscriptionActive: boolean }): Promise<Decision | null> {
    const p = this.position;
    if (this.stopped || !p) return null;

    // catat sejak kapan harga di luar range
    if (inRange(p, price)) p.outOfRangeSince = null;
    else if (!p.outOfRangeSince) p.outOfRangeSince = now;

    const decision = decide(this.d.config, p, {
      now, price, gasUsdPerAction: this.gas,
      permissionValid: isPermissionActive(this.d.permission, now),
      subscriptionActive: opts.subscriptionActive,
    });

    switch (decision.kind) {
      case 'rebalance': await this.rebalance(price, now, decision.reason); break;
      case 'compound': await this.compound(price, now, decision.reason); break;
      case 'stop': await this.exit(price, now, decision.reason); break;
      case 'alert': await this.emit('alert', decision.reason, now); break;
      case 'pause': this.stopped = true; await this.emit('paused', decision.reason, now); break;
      case 'hold': break;
    }
    return decision;
  }

  private withdrawable(price: number): Amounts {
    const p = this.position!;
    const a = amountsForLiquidity(p.liquidity, price, p.range.lower, p.range.upper);
    // pembukuan sederhana: fee dihitung dalam token1 (USD)
    return { amount0: a.amount0, amount1: a.amount1 + p.uncollectedFeesUsd };
  }

  private async rebalance(price: number, now: Date, reason: string) {
    const p = this.position!, cfg = this.d.config, pool = this.d.pool, perm = this.d.permission;
    const have = this.withdrawable(price);
    const value = have.amount0 * price + have.amount1;
    const newRange = rangeForPool(pool, price, cfg.range_width_pct);
    const target = amountsForLiquidity(1, price, newRange.lower, newRange.upper);
    const swap = swapForRange(have, price, target);
    const swapValue = swap.zeroForOne ? swap.amountIn * price : swap.amountIn;
    const swapCost = swapValue * (pool.feeBps + (this.d.swapImpactBps ?? 5)) / 10_000;

    const exitCalls = planExit(perm, pool, this.tokenId!, p.liquidity, amountsForLiquidity(p.liquidity, price, p.range.lower, p.range.upper), cfg.slippage_bps, now);
    const swapCalls = planSwap(perm, pool, swap, cfg.slippage_bps);
    const tv = target.amount0 * price + target.amount1;
    const after = value - swapCost;
    const mintAmounts = { amount0: (target.amount0 * after) / tv, amount1: (target.amount1 * after) / tv };
    const mintCalls = planMint(perm, pool, newRange, mintAmounts, cfg.slippage_bps, now);
    const calls = [...exitCalls, ...swapCalls, ...mintCalls];
    const gas = this.gasFor(calls);

    // tokenId baru boleh dipakai oleh mint (tidak perlu ada di owned set)
    if (!(await this.send(calls, 'rebalance', now))) return;

    const old = p.range;
    p.range = newRange;
    p.liquidity = liquidityForValue(after - gas, price, newRange.lower, newRange.upper);
    p.uncollectedFeesUsd = 0;
    p.lifetimeCostsUsd += swapCost + gas;
    p.rebalanceTimes.push(now);
    p.outOfRangeSince = null;
    this.tokenId = this.nextTokenId++;
    await this.emit('rebalanced', reason, now, {
      price, old_range: [old.lower, old.upper], new_range: [newRange.lower, newRange.upper], cost_usd: +(swapCost + gas).toFixed(4),
    });
  }

  private async compound(price: number, now: Date, reason: string) {
    const p = this.position!, pool = this.d.pool;
    const fees = p.uncollectedFeesUsd;
    const ratio = amountsForLiquidity(1, price, p.range.lower, p.range.upper);
    const rv = ratio.amount0 * price + ratio.amount1;
    const amounts = { amount0: (ratio.amount0 * fees) / rv, amount1: (ratio.amount1 * fees) / rv };
    const calls = planCompound(this.d.permission, pool, this.tokenId!, amounts, this.d.config.slippage_bps, now);
    if (!(await this.send(calls, 'compound', now))) return;
    const gas = this.gasFor(calls);
    p.liquidity += liquidityForValue(fees - gas, price, p.range.lower, p.range.upper);
    p.uncollectedFeesUsd = 0;
    p.lifetimeCostsUsd += gas;
    await this.emit('compounded', reason, now, { fees_usd: +fees.toFixed(4), gas_usd: gas });
  }

  /** Tarik semua ke wallet member. Dipakai stop-loss dan kill switch. */
  async exit(price: number, now: Date, reason: string) {
    const p = this.position;
    if (!p || this.stopped) return;
    const calls = planExit(this.d.permission, this.d.pool, this.tokenId!, p.liquidity, amountsForLiquidity(p.liquidity, price, p.range.lower, p.range.upper), this.d.config.slippage_bps, now);
    if (!(await this.send(calls, 'tarik semua', now))) return;
    const gas = this.gasFor(calls);
    this.exitedValueUsd = liquidityValue(p, price) + p.uncollectedFeesUsd - gas;
    p.lifetimeCostsUsd += gas;
    this.stopped = true;
    await this.emit('stopped', reason, now, { value_usd: +this.exitedValueUsd.toFixed(2) });
  }

  async snapshot(price: number, now: Date) {
    const p = this.position;
    if (!p) return;
    const m = metrics(p, price);
    await this.d.sink.snapshot({
      agent_id: this.d.config.id, user_id: this.d.config.user_id, captured_at: now, is_simulated: this.d.executor.simulated,
      price, range_lower: p.range.lower, range_upper: p.range.upper, in_range: m.inRange,
      position_value_usd: this.stopped && this.exitedValueUsd !== null ? this.exitedValueUsd : m.positionValueUsd,
      fees_usd: m.feesUsd, il_usd: m.ilUsd, net_vs_hodl_pct: m.netVsHodlPct,
    });
  }
}
