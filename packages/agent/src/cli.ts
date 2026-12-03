/**
 * Jalankan simulasi dari terminal:
 *   npm run sim                                   -> 30 hari, 3 preset x 3 skenario pasar
 *   npm run sim -- --days 90 --modal 15000000 --seed 7
 * Tidak ada transaksi on-chain. Tidak ada dana sungguhan.
 */
import { parseArgs } from 'node:util';
import { dailySummary } from './core/alerts.ts';
import { formatIdr, formatIdrSigned, formatPct } from './core/money.ts';
import { PRESETS } from './core/presets.ts';
import type { AgentConfig, Preset } from './core/types.ts';
import { POOLS } from './dlmm/config.ts';
import { simulate } from './sim/simulate.ts';

const { values } = parseArgs({
  options: {
    days: { type: 'string', default: '30' },
    modal: { type: 'string', default: '10000000' }, // Rupiah
    kurs: { type: 'string', default: '16500' }, // USD/IDR, asumsi simulasi
    price: { type: 'string', default: '150' }, // harga SOL awal (USD)
    seed: { type: 'string', default: '42' },
  },
});

const usdIdr = +values.kurs!;
const capitalUsd = +values.modal! / usdIdr;
const pool = POOLS[0];

const SCENARIOS = [
  { name: 'Datar', drift: 0 },
  { name: 'Naik kuat', drift: 2 },
  { name: 'Turun kuat', drift: -2 },
];

console.log(`\nASYM Agent · Meteora DLMM ${pool.pair} · simulasi ${values.days} hari · modal ${formatIdr(+values.modal!)}`);
console.log(`(paper, tanpa dana sungguhan; kurs asumsi Rp ${usdIdr.toLocaleString('id-ID')}/USD)\n`);

let lastSummary = '';
for (const sc of SCENARIOS) {
  console.log(`Skenario pasar: ${sc.name}`);
  const rows = [];
  for (const preset of Object.keys(PRESETS) as Preset[]) {
    const ps = PRESETS[preset];
    const config: AgentConfig = {
      id: `sim-${preset}`, user_id: 'sim', network: 'solana-devnet',
      wallet_address: 'SimMember1111111111111111111111111111111111', vault_address: null,
      preset, capital_cap_usd: capitalUsd, range_width_pct: ps.rangeWidthPct, rebalance_trigger: ps.rebalanceTrigger,
      max_rebalances_per_week: ps.maxRebalancesPerWeek, auto_stop_loss_pct: ps.autoStopLossPct, slippage_bps: 50,
      status: 'simulating', permission_expires_at: null, permission_revoked_at: null,
    };
    const r = await simulate({ config, pool, days: +values.days!, startPrice: +values.price!, seed: +values.seed!, annualDrift: sc.drift });
    rows.push({
      preset: ps.name,
      'nilai akhir': formatIdr(r.finalValueUsd * usdIdr),
      'untung/rugi': `${formatIdrSigned((r.finalValueUsd - capitalUsd) * usdIdr)} (${formatPct(r.pnlPct)})`,
      'vs simpan saja': formatIdrSigned((r.finalValueUsd - r.hodlValueUsd) * usdIdr),
      fee: formatIdr(r.feesUsd * usdIdr),
      biaya: formatIdr(r.costsUsd * usdIdr),
      rebalance: r.rebalances,
      'in-range': r.timeInRangePct.toFixed(0) + '%',
      diblokir: r.blockedTx,
      status: r.stopped ? 'batas rugi' : 'jalan',
    });
    if (sc.drift === 0 && preset === 'seimbang') {
      lastSummary = dailySummary({ pair: pool.pair, capitalUsd, valueUsd: r.finalValueUsd, feesUsd: r.feesUsd, hodlUsd: r.hodlValueUsd, usdIdr, inRange: true, rebalancesToday: 0 });
    }
  }
  console.table(rows);
}
console.log('Contoh notifikasi WA/Telegram (Seimbang, pasar datar):\n');
console.log(lastSummary + '\n');
