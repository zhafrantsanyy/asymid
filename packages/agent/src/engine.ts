/**
 * Loop inti Agent untuk satu posisi DLMM:
 *   pantau harga -> putuskan (core/strategy) -> susun panggilan keeper (vault/plan)
 *   -> periksa izin brankas (vault/policy) -> kirim (executor) -> catat event & snapshot.
 *
 * Pembukuan di sini adalah pembukuan "paper" (simulasi). Saat devnet aktif, keadaan posisi dibaca ulang
 * dari chain setelah setiap transaksi.
 */
import { decide, type Decision } from './core/strategy.ts';
import { PRESETS } from './core/presets.ts';
import type { AgentConfig, AgentEvent, AgentSnapshot, EventKind } from './core/types.ts';
import { ENGINE_DEFAULTS, type PoolSpec } from './dlmm/config.ts';
import { binPrice } from './dlmm/math.ts';
import {
  activeBin, amounts, distribute, inRange, liquidityValue, metrics, openPosition, rangeAround, type DlmmPosition,
} from './dlmm/position.ts';
import type { Executor } from './executor.ts';
import { planCompound, planExit, planOpen, planRebalance, type VaultAccounts } from './vault/plan.ts';
import { checkKeeperPlan, type KeeperIx, type VaultState } from './vault/policy.ts';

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
  vault: VaultState;
  accounts: VaultAccounts;
  executor: Executor;
  sink: Sink;
  txUsdPerAction?: number;
}

export class AgentEngine {
  position: DlmmPosition | null = null;
  stopped = false;
  exitedValueUsd: number | null = null;
  private readonly d: EngineDeps;
  constructor(deps: EngineDeps) { this.d = deps; }

  private get tx() { return this.d.txUsdPerAction ?? ENGINE_DEFAULTS.txUsdPerAction; }
  private get shape() { return PRESETS[this.d.config.preset].shape; }

  private async emit(kind: EventKind, message: string, at: Date, data: Record<string, unknown> = {}) {
    await this.d.sink.event({ agent_id: this.d.config.id, user_id: this.d.config.user_id, kind, message, data, at });
  }

  /** Periksa rencana terhadap izin brankas. Kalau satu saja ditolak, tidak ada yang dikirim. */
  private async send(plan: KeeperIx[], label: string, now: Date): Promise<boolean> {
    const a = this.d.accounts;
    const owners = new Map([[a.vaultTokenX, a.vault], [a.vaultTokenY, a.vault]]);
    const v = checkKeeperPlan(this.d.vault, plan, { now, signer: a.keeper, tokenOwner: (k) => owners.get(k), positionOwner: (k) => (k === a.position ? a.vault : undefined) });
    if (!v.ok) {
      await this.emit('alert', `Transaksi "${label}" diblokir izin brankas: ${v.reason}. Tidak ada yang dikirim.`, now, { blocked: true });
      return false;
    }
    await this.d.executor.execute(plan, label);
    return true;
  }

  async start(price: number, now: Date): Promise<void> {
    const cfg = this.d.config;
    const plan = planOpen(this.d.accounts);
    if (!(await this.send(plan, 'buka posisi', now))) return;
    const pos = openPosition(cfg.capital_cap_usd - this.tx * plan.length, price, cfg.range_width_pct, this.shape, this.d.pool, now);
    pos.initialCapitalUsd = cfg.capital_cap_usd;
    pos.lifetimeCostsUsd = this.tx * plan.length;
    this.position = pos;
    const m = metrics(pos, price, this.d.pool);
    await this.emit('opened', `Posisi dibuka di range ${m.rangeLowerPrice.toFixed(2)}–${m.rangeUpperPrice.toFixed(2)} (${pos.upper - pos.lower + 1} bin, ${this.shape}).`, now, { price });
  }

  view(price: number, now: Date) {
    const p = this.position!, pool = this.d.pool;
    const m = metrics(p, price, pool);
    const a = activeBin(price, pool);
    const band = Math.max(1, Math.floor((p.upper - p.lower + 1) * ENGINE_DEFAULTS.nearEdgeFraction));
    return {
      now, price, rangeLower: m.rangeLowerPrice, rangeUpper: m.rangeUpperPrice,
      outside: !m.inRange, nearEdge: a <= p.lower + band || a >= p.upper - band,
      outOfRangeSince: p.outOfRangeSince, rebalanceTimes: p.rebalanceTimes,
      totalValueUsd: m.positionValueUsd, initialCapitalUsd: p.initialCapitalUsd, uncollectedFeesUsd: p.uncollectedFeesUsd,
    };
  }

  async tick(price: number, now: Date, opts: { subscriptionActive: boolean }): Promise<Decision | null> {
    const p = this.position;
    if (this.stopped || !p) return null;
    if (inRange(p, price, this.d.pool)) p.outOfRangeSince = null;
    else if (!p.outOfRangeSince) p.outOfRangeSince = now;

    const vs = this.d.vault;
    const decision = decide(this.d.config, this.view(price, now), {
      permissionValid: vs.revokedAt === null && now < vs.keeperExpiresAt,
      subscriptionActive: opts.subscriptionActive,
      dwellMinutes: ENGINE_DEFAULTS.outOfRangeDwellMinutes,
      compoundThresholdUsd: Math.max(ENGINE_DEFAULTS.compoundMinUsd, this.tx * 2 * ENGINE_DEFAULTS.compoundTxMultiple),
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

  private async rebalance(price: number, now: Date, reason: string) {
    const p = this.position!, pool = this.d.pool;
    const have = amounts(p, price, pool);
    have.y += p.uncollectedFeesUsd; // fee ikut diambil saat rebalance
    const value = have.x * price + have.y;

    const r = rangeAround(price, this.d.config.range_width_pct, pool);
    const unit = { ...p, bins: distribute(1, r.lower, r.upper, this.shape, price, pool) };
    const want = amounts(unit, price, pool); // komposisi untuk nilai 1 USD
    const wantX = want.x * value;
    const swapUsd = Math.abs(have.x - wantX) * price;
    const swap = swapUsd > 0.01 ? { xToY: have.x > wantX, minAmountOut: swapUsd * (1 - this.d.config.slippage_bps / 10_000) } : undefined;

    const plan = planRebalance(this.d.accounts, swap);
    if (!(await this.send(plan, 'rebalance', now))) return;

    const cost = swapUsd * (pool.baseFeeBps / 10_000) + this.tx * plan.length;
    const old = [binPrice(p.lower, pool), binPrice(p.upper + 1, pool)];
    p.lower = r.lower; p.upper = r.upper; p.lastActive = r.active;
    p.bins = distribute(value - cost, r.lower, r.upper, this.shape, price, pool);
    p.uncollectedFeesUsd = 0;
    p.lifetimeCostsUsd += cost;
    p.rebalanceTimes.push(now);
    p.outOfRangeSince = null;
    await this.emit('rebalanced', reason, now, {
      price, old_range: old, new_range: [binPrice(r.lower, pool), binPrice(r.upper + 1, pool)], cost_usd: +cost.toFixed(4),
    });
  }

  private async compound(price: number, now: Date, reason: string) {
    const p = this.position!;
    const plan = planCompound(this.d.accounts);
    if (!(await this.send(plan, 'compound', now))) return;
    const fees = p.uncollectedFeesUsd;
    const cost = this.tx * plan.length;
    const lv = liquidityValue(p, price, this.d.pool);
    const k = (lv + fees - cost) / lv;
    for (const [i, L] of p.bins) p.bins.set(i, L * k);
    p.uncollectedFeesUsd = 0;
    p.lifetimeCostsUsd += cost;
    await this.emit('compounded', reason, now, { fees_usd: +fees.toFixed(4), cost_usd: cost });
  }

  /** Tarik semua ke brankas member. Dipakai batas rugi dan kill switch. */
  async exit(price: number, now: Date, reason: string) {
    const p = this.position;
    if (!p || this.stopped) return;
    const plan = planExit(this.d.accounts);
    if (!(await this.send(plan, 'tarik semua', now))) return;
    const cost = this.tx * plan.length;
    this.exitedValueUsd = liquidityValue(p, price, this.d.pool) + p.uncollectedFeesUsd - cost;
    p.lifetimeCostsUsd += cost;
    this.stopped = true;
    await this.emit('stopped', reason, now, { value_usd: +this.exitedValueUsd.toFixed(2) });
  }

  async snapshot(price: number, now: Date) {
    const p = this.position;
    if (!p) return;
    const m = metrics(p, price, this.d.pool);
    await this.d.sink.snapshot({
      agent_id: this.d.config.id, user_id: this.d.config.user_id, captured_at: now, is_simulated: this.d.executor.simulated,
      price, range_lower: m.rangeLowerPrice, range_upper: m.rangeUpperPrice, in_range: m.inRange,
      position_value_usd: this.stopped && this.exitedValueUsd !== null ? this.exitedValueUsd : m.positionValueUsd,
      fees_usd: m.feesUsd, il_usd: m.ilUsd, net_vs_hodl_pct: m.netVsHodlPct,
    });
  }
}
