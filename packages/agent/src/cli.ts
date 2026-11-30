/**
 * Jalankan simulasi dari terminal:
 *   npm run sim                      -> 30 hari, 3 preset, beberapa skenario pasar
 *   npm run sim -- --days 90 --capital 2000 --seed 7
 * Tidak ada transaksi on-chain. Tidak ada dana sungguhan.
 */
import { parseArgs } from 'node:util';
import { POOLS_BASE_SEPOLIA } from './config.ts';
import { simulate } from './sim/simulate.ts';
import type { AgentConfig, Preset } from './types.ts';

const { values } = parseArgs({
  options: {
    days: { type: 'string', default: '30' },
    capital: { type: 'string', default: '1000' },
    price: { type: 'string', default: '3000' },
    seed: { type: 'string', default: '42' },
  },
});

const PRESETS: Record<Preset, { width: number; reb: number }> = {
  konservatif: { width: 20, reb: 1 },
  seimbang: { width: 10, reb: 2 },
  aktif: { width: 5, reb: 4 },
};

const SCENARIOS = [
  { name: 'Datar', drift: 0 },
  { name: 'Naik kuat', drift: 1.5 },
  { name: 'Turun kuat', drift: -1.5 },
];

const pool = POOLS_BASE_SEPOLIA[0];
const usd = (n: number) => '$' + n.toFixed(2);
const pct = (n: number) => (n >= 0 ? '+' : '') + n.toFixed(2) + '%';

console.log(`\nASYM Agent · simulasi ${values.days} hari · ${pool.pair} ${pool.feeBps / 100}% · modal ${usd(+values.capital!)} (paper, tanpa dana sungguhan)\n`);

for (const sc of SCENARIOS) {
  console.log(`Skenario pasar: ${sc.name}`);
  const rows = [];
  for (const [preset, p] of Object.entries(PRESETS) as [Preset, { width: number; reb: number }][]) {
    const config: AgentConfig = {
      id: `sim-${preset}`, user_id: 'sim', wallet_address: '0x00000000000000000000000000000000000b0b01',
      preset, capital_cap_usd: +values.capital!, range_width_pct: p.width, rebalance_trigger: 'out_of_range',
      max_rebalances_per_week: p.reb, auto_stop_loss_pct: 8, slippage_bps: 50, status: 'simulating',
      permission_expires_at: null, permission_revoked_at: null,
    };
    const r = await simulate({ config, pool, days: +values.days!, startPrice: +values.price!, seed: +values.seed!, annualDrift: sc.drift });
    rows.push({
      preset, 'harga akhir': r.finalPrice.toFixed(0), 'nilai akhir': usd(r.finalValueUsd), 'vs HODL': pct(r.netVsHodlPct),
      fee: usd(r.feesUsd), biaya: usd(r.costsUsd), rebalance: r.rebalances, compound: r.compounds,
      'in-range': r.timeInRangePct.toFixed(0) + '%', 'tx diblokir': r.blockedTx, status: r.stopped ? 'stop-loss' : 'jalan',
    });
  }
  console.table(rows);
}
