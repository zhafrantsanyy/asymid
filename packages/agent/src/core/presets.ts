/**
 * Tiga preset strategi untuk member. Bahasanya sengaja bahasa trader, bukan bahasa DeFi.
 *
 * - Santai:   range lebar, likuiditas rata (Spot). Jarang rebalance, fee lebih kecil, paling tenang.
 * - Seimbang: range sedang, likuiditas menumpuk di tengah (Curve). Pilihan default.
 * - Aktif:    range sempit, likuiditas di tepi (Bid-Ask). Fee lebih besar saat harga bergerak,
 *             tapi lebih sering rebalance dan risiko lebih tinggi.
 */
import type { Preset, RebalanceTrigger } from './types.ts';

export type Shape = 'spot' | 'curve' | 'bidask';

export interface PresetSpec {
  id: Preset;
  name: string;
  tagline: string;
  shape: Shape;
  rangeWidthPct: number;
  maxRebalancesPerWeek: number;
  rebalanceTrigger: RebalanceTrigger;
  autoStopLossPct: number;
}

export const PRESETS: Record<Preset, PresetSpec> = {
  santai: {
    id: 'santai', name: 'Santai', tagline: 'Range lebar, jarang diutak-atik. Cocok untuk mulai.',
    shape: 'spot', rangeWidthPct: 15, maxRebalancesPerWeek: 1, rebalanceTrigger: 'out_of_range', autoStopLossPct: 10,
  },
  seimbang: {
    id: 'seimbang', name: 'Seimbang', tagline: 'Range sedang, modal menumpuk di sekitar harga sekarang.',
    shape: 'curve', rangeWidthPct: 8, maxRebalancesPerWeek: 3, rebalanceTrigger: 'out_of_range', autoStopLossPct: 8,
  },
  aktif: {
    id: 'aktif', name: 'Aktif', tagline: 'Range sempit, fee lebih besar, lebih sering rebalance. Risiko lebih tinggi.',
    shape: 'bidask', rangeWidthPct: 4, maxRebalancesPerWeek: 7, rebalanceTrigger: 'out_of_range', autoStopLossPct: 6,
  },
};
