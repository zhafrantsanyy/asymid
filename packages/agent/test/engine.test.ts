import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dailySummary, eventMessage } from '../src/core/alerts.ts';
import { formatIdr, formatIdrSigned, pnlIdr } from '../src/core/money.ts';
import { PRESETS } from '../src/core/presets.ts';
import { decide, type PositionView } from '../src/core/strategy.ts';
import type { AgentConfig } from '../src/core/types.ts';
import { assertDevnet, POOLS } from '../src/dlmm/config.ts';
import { binIdFromPrice, binPrice, binsForWidth, shapeWeights } from '../src/dlmm/math.ts';
import { amounts, liquidityValue, openPosition } from '../src/dlmm/position.ts';
import { DevnetExecutor } from '../src/executor.ts';
import { simulate } from '../src/sim/simulate.ts';

const pool = POOLS[0];
const T0 = new Date('2026-12-05T00:00:00Z');
const cfg = (over: Partial<AgentConfig> = {}): AgentConfig => ({
  id: 'a1', user_id: 'u1', network: 'solana-devnet', wallet_address: 'Member11111111111111111111111111111111111111', vault_address: null,
  preset: 'seimbang', capital_cap_usd: 600, range_width_pct: 8, rebalance_trigger: 'out_of_range', max_rebalances_per_week: 3,
  auto_stop_loss_pct: 8, slippage_bps: 50, status: 'simulating', permission_expires_at: null, permission_revoked_at: null, ...over,
});
const view = (over: Partial<PositionView> = {}): PositionView => ({
  now: T0, price: 150, rangeLower: 138, rangeUpper: 162, outside: false, nearEdge: false, outOfRangeSince: null,
  rebalanceTimes: [], totalValueUsd: 600, initialCapitalUsd: 600, uncollectedFeesUsd: 0, ...over,
});
const guards = { permissionValid: true, subscriptionActive: true, dwellMinutes: 30, compoundThresholdUsd: 3 };

test('DLMM: harga bin sesuai rumus SDK dan desimal SOL/USDC', () => {
  const id = binIdFromPrice(150, pool);
  assert.ok(binPrice(id, pool) <= 150 && binPrice(id + 1, pool) > 150);
  assert.ok(Math.abs(binPrice(id + 1, pool) / binPrice(id, pool) - 1.001) < 1e-12, 'bin step 10 = 0,1%');
  assert.equal(binsForWidth(8, pool) % 2, 1);
  assert.ok(binsForWidth(100, pool) <= 1400, 'tidak melebihi batas program');
});

test('DLMM: bentuk Spot rata, Curve menumpuk di tengah, Bid-Ask di tepi', () => {
  const s = shapeWeights('spot', -10, 10, 0), c = shapeWeights('curve', -10, 10, 0), b = shapeWeights('bidask', -10, 10, 0);
  assert.ok(Math.abs(s.get(0)! - s.get(10)!) < 1e-12);
  assert.ok(c.get(0)! > c.get(10)!);
  assert.ok(b.get(10)! > b.get(0)!);
  for (const w of [s, c, b]) assert.ok(Math.abs([...w.values()].reduce((x, y) => x + y) - 1) < 1e-9);
});

test('DLMM: nilai saat dibuka = modal; harga turun -> isi jadi SOL, naik -> jadi USDC', () => {
  const p = openPosition(600, 150, 8, 'spot', pool, T0);
  assert.ok(Math.abs(liquidityValue(p, 150, pool) - 600) < 0.5);
  assert.ok(amounts(p, 120, pool).y < 1e-9, 'di bawah range: semua SOL');
  assert.ok(amounts(p, 190, pool).x < 1e-9, 'di atas range: semua USDC');
});

test('strategi: hold, tunggu jeda, rebalance, jatah mingguan, notify_only', () => {
  assert.equal(decide(cfg(), view(), guards).kind, 'hold');
  const out = { outside: true, price: 170, outOfRangeSince: T0 };
  assert.equal(decide(cfg(), view({ ...out, now: new Date(T0.getTime() + 5 * 60_000) }), guards).kind, 'hold');
  assert.equal(decide(cfg(), view({ ...out, now: new Date(T0.getTime() + 31 * 60_000) }), guards).kind, 'rebalance');
  const used = [1, 2, 3].map((h) => new Date(T0.getTime() - h * 3600_000));
  assert.equal(decide(cfg(), view({ ...out, now: new Date(T0.getTime() + 3600_000), rebalanceTimes: used }), guards).kind, 'alert');
  assert.equal(decide(cfg({ rebalance_trigger: 'notify_only' }), view(out), guards).kind, 'alert');
});

test('strategi: batas rugi, izin dicabut, langganan habis, compound', () => {
  assert.equal(decide(cfg(), view({ totalValueUsd: 540 }), guards).kind, 'stop');
  assert.equal(decide(cfg(), view(), { ...guards, permissionValid: false }).kind, 'pause');
  assert.equal(decide(cfg(), view(), { ...guards, subscriptionActive: false }).kind, 'pause');
  assert.equal(decide(cfg(), view({ uncollectedFeesUsd: 4 }), guards).kind, 'compound');
});

test('preset: tiga pilihan dengan bentuk berbeda', () => {
  assert.deepEqual(Object.values(PRESETS).map((p) => p.shape), ['spot', 'curve', 'bidask']);
});

test('Rupiah: format dan P&L', () => {
  assert.equal(formatIdr(1250000), 'Rp 1.250.000');
  assert.equal(formatIdrSigned(-85000.4), '-Rp 85.000');
  const p = pnlIdr({ capitalUsd: 600, valueUsd: 630, feesUsd: 40, hodlUsd: 610, usdIdr: 16500 });
  assert.equal(p.untungRugiIdr, 495000);
  assert.equal(p.vsSimpanSajaIdr, 330000);
});

test('notifikasi WA/Telegram berbahasa Indonesia dan menyebut dana tetap di brankas', () => {
  const m = eventMessage({ agent_id: 'a', user_id: 'u', kind: 'rebalanced', message: 'Range dipindah.', data: { cost_usd: 0.05 }, at: T0 }, { pair: 'SOL/USDC', usdIdr: 16500 });
  assert.match(m, /Range dipindah/);
  assert.match(m, /Biaya: Rp 825/);
  assert.match(m, /brankas kamu/);
  assert.match(dailySummary({ pair: 'SOL/USDC', capitalUsd: 600, valueUsd: 612, feesUsd: 15, hodlUsd: 605, usdIdr: 16500, inRange: true, rebalancesToday: 1 }), /Nilai sekarang: Rp 10\.098\.000/);
});

test('simulasi 30 hari: jalan, bisa diulang, tidak ada transaksi diblokir', async () => {
  const a = await simulate({ config: cfg(), pool, days: 30, startPrice: 150, seed: 3 });
  const b = await simulate({ config: cfg(), pool, days: 30, startPrice: 150, seed: 3 });
  assert.equal(a.finalValueUsd, b.finalValueUsd);
  assert.equal(a.blockedTx, 0);
  assert.ok(a.feesUsd > 0 && a.compounds > 0);
  assert.ok(a.sink.snapshots.every((s) => s.is_simulated));
});

test('simulasi crash: batas rugi menarik likuiditas ke brankas', async () => {
  const prices = Array.from({ length: 400 }, (_, i) => 150 * (1 - i * 0.001));
  const r = await simulate({ config: cfg({ auto_stop_loss_pct: 5 }), pool, days: 1, startPrice: 150, seed: 1, prices });
  assert.equal(r.stopped, true);
  assert.ok(r.sink.events.some((e) => e.kind === 'stopped'));
});

test('mainnet selalu ditolak', () => {
  assert.throws(() => assertDevnet('solana-mainnet'));
  assert.throws(() => new DevnetExecutor('solana-mainnet'));
  assert.doesNotThrow(() => new DevnetExecutor('solana-devnet'));
});
