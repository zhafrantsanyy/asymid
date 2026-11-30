import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertTestnet, POOLS_BASE_SEPOLIA, UNISWAP_V3_BASE_SEPOLIA } from '../src/config.ts';
import { TestnetExecutor } from '../src/executor.ts';
import { openPosition } from '../src/position.ts';
import { simulate } from '../src/sim/simulate.ts';
import { decide } from '../src/strategy.ts';
import type { AgentConfig } from '../src/types.ts';
import { amountsForLiquidity, liquidityForValue, rangeAround } from '../src/v3math.ts';

const pool = POOLS_BASE_SEPOLIA[0];
const T0 = new Date('2026-12-01T00:00:00Z');
const cfg = (over: Partial<AgentConfig> = {}): AgentConfig => ({
  id: 'a1', user_id: 'u1', wallet_address: '0x1111111111111111111111111111111111111111', preset: 'seimbang',
  capital_cap_usd: 1000, range_width_pct: 10, rebalance_trigger: 'out_of_range', max_rebalances_per_week: 2,
  auto_stop_loss_pct: 8, slippage_bps: 50, status: 'simulating', permission_expires_at: null, permission_revoked_at: null, ...over,
});
const ctx = (price: number, now = T0, over = {}) => ({ now, price, permissionValid: true, subscriptionActive: true, ...over });

test('matematika v3: nilai posisi sama dengan modal saat dibuka', () => {
  const r = rangeAround(3000, 10, 10, -12);
  assert.ok(r.lower < 3000 && r.upper > 3000);
  assert.ok(Math.abs(r.lower / 3000 - 0.9) < 0.01 && Math.abs(r.upper / 3000 - 1.1) < 0.01);
  assert.ok(r.tickLower < 0 && r.tickLower % 10 === 0, 'tick sesuai desimal on-chain & tick spacing');
  const L = liquidityForValue(1000, 3000, r.lower, r.upper);
  const a = amountsForLiquidity(L, 3000, r.lower, r.upper);
  assert.ok(Math.abs(a.amount0 * 3000 + a.amount1 - 1000) < 1e-6);
  // di bawah range: semua jadi token0; di atas: semua token1
  assert.equal(amountsForLiquidity(L, 2000, r.lower, r.upper).amount1, 0);
  assert.equal(amountsForLiquidity(L, 4000, r.lower, r.upper).amount0, 0);
});

test('strategi: di dalam range = hold', () => {
  const p = openPosition(1000, 3000, 10, pool, T0);
  assert.equal(decide(cfg(), p, ctx(3050)).kind, 'hold');
});

test('strategi: keluar range menunggu jeda dulu, lalu rebalance', () => {
  const p = openPosition(1000, 3000, 10, pool, T0);
  p.outOfRangeSince = T0;
  assert.equal(decide(cfg(), p, ctx(3400, new Date(T0.getTime() + 5 * 60_000))).kind, 'hold');
  assert.equal(decide(cfg(), p, ctx(3400, new Date(T0.getTime() + 31 * 60_000))).kind, 'rebalance');
});

test('strategi: jatah rebalance mingguan dihormati', () => {
  const p = openPosition(1000, 3000, 10, pool, T0);
  p.outOfRangeSince = T0;
  p.rebalanceTimes = [new Date(T0.getTime() - 86_400_000), new Date(T0.getTime() - 3600_000)];
  assert.equal(decide(cfg(), p, ctx(3400, new Date(T0.getTime() + 3600_000))).kind, 'alert');
});

test('strategi: notify_only tidak pernah rebalance', () => {
  const p = openPosition(1000, 3000, 10, pool, T0);
  p.outOfRangeSince = new Date(T0.getTime() - 86_400_000);
  assert.equal(decide(cfg({ rebalance_trigger: 'notify_only' }), p, ctx(3400)).kind, 'alert');
});

test('strategi: stop-loss, izin dicabut, dan langganan habis', () => {
  const p = openPosition(1000, 3000, 10, pool, T0);
  assert.equal(decide(cfg(), p, ctx(2300)).kind, 'stop');
  assert.equal(decide(cfg(), p, ctx(3000, T0, { permissionValid: false })).kind, 'pause');
  assert.equal(decide(cfg(), p, ctx(3000, T0, { subscriptionActive: false })).kind, 'pause');
});

test('strategi: compound saat fee cukup besar', () => {
  const p = openPosition(1000, 3000, 10, pool, T0);
  p.uncollectedFeesUsd = 1;
  assert.equal(decide(cfg(), p, ctx(3000)).kind, 'hold');
  p.uncollectedFeesUsd = 6;
  assert.equal(decide(cfg(), p, ctx(3000)).kind, 'compound');
});

test('simulasi 30 hari berjalan, hasil bisa diulang, tidak ada tx diblokir', async () => {
  const a = await simulate({ config: cfg(), pool, days: 30, startPrice: 3000, seed: 1 });
  const b = await simulate({ config: cfg(), pool, days: 30, startPrice: 3000, seed: 1 });
  assert.equal(a.finalValueUsd, b.finalValueUsd);
  assert.equal(a.blockedTx, 0);
  assert.ok(a.compounds > 0);
  assert.ok(a.sink.snapshots.length >= 24 * 29);
  assert.ok(a.sink.snapshots.every((s) => s.is_simulated));
});

test('simulasi crash: stop-loss menarik likuiditas', async () => {
  const prices = Array.from({ length: 300 }, (_, i) => 3000 * (1 - i * 0.001));
  const r = await simulate({ config: cfg({ auto_stop_loss_pct: 5 }), pool, days: 1, startPrice: 3000, seed: 1, prices });
  assert.equal(r.stopped, true);
  assert.ok(r.sink.events.some((e) => e.kind === 'stopped'));
});

test('mainnet selalu ditolak', () => {
  assert.throws(() => assertTestnet(8453));
  assert.throws(() => new TestnetExecutor(1));
  assert.doesNotThrow(() => new TestnetExecutor(UNISWAP_V3_BASE_SEPOLIA.chainId));
});
