/**
 * Meteora DLMM di Solana.
 *
 * Program DLMM (ID sama di devnet & mainnet, dari LBCLMM_PROGRAM_IDS di @meteora-ag/dlmm@1.9.14):
 *   LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo
 *
 * Fase ini: simulasi + devnet. Executor menolak mainnet (lihat `assertDevnet`).
 */
import type { Network } from '../core/types.ts';

export const DLMM_PROGRAM_ID = 'LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo';

export const ALLOWED_NETWORKS: ReadonlySet<Network> = new Set<Network>(['solana-devnet']);

export function assertDevnet(network: Network): void {
  if (!ALLOWED_NETWORKS.has(network)) {
    throw new Error(`Jaringan ${network} belum diizinkan. Fase ini hanya simulasi/devnet, tidak ada dana sungguhan.`);
  }
}

export interface TokenSpec { symbol: string; decimals: number; mint: { devnet: string; mainnet: string } }

export const TOKENS = {
  SOL: { symbol: 'SOL', decimals: 9, mint: { devnet: 'So11111111111111111111111111111111111111112', mainnet: 'So11111111111111111111111111111111111111112' } },
  USDC: { symbol: 'USDC', decimals: 6, mint: { devnet: '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU', mainnet: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v' } },
} as const satisfies Record<string, TokenSpec>;

export interface PoolSpec {
  pair: string;
  tokenX: TokenSpec;
  tokenY: TokenSpec;
  /** jarak harga antar bin dalam basis poin (10 = 0,1%). */
  binStep: number;
  /** fee dasar pool dalam basis poin. */
  baseFeeBps: number;
  /** alamat pool (lb_pair) per jaringan; null = dicari lewat SDK saat runtime. */
  lbPair: { devnet: string | null; mainnet: string | null };
  /** volatilitas tahunan untuk generator harga simulasi. */
  annualVol: number;
  /**
   * Model simulasi: berapa kali per tahun likuiditas di bin aktif "berputar" oleh trading bolak-balik.
   * Perkiraan kasar; dikalibrasi dengan data pool asli sebelum angka ditunjukkan ke member.
   */
  activeBinTurnoverPerYear: number;
  /**
   * Model simulasi: porsi fee teoretis yang benar-benar didapat (sisanya hilang ke arbitrase,
   * LP lain yang lebih cepat, dsb.). Sengaja konservatif.
   */
  feeCaptureRatio: number;
}

export const POOLS: PoolSpec[] = [
  {
    pair: 'SOL/USDC',
    tokenX: TOKENS.SOL,
    tokenY: TOKENS.USDC,
    binStep: 10,
    baseFeeBps: 10,
    lbPair: { devnet: null, mainnet: null },
    annualVol: 0.75,
    activeBinTurnoverPerYear: 8_000,
    feeCaptureRatio: 0.5,
  },
];

/** Batas dari program DLMM: satu posisi default 70 bin, maksimal 1.400 bin. */
export const DEFAULT_BINS_PER_POSITION = 70;
export const MAX_BINS_PER_POSITION = 1400;

export const ENGINE_DEFAULTS = {
  /** harga harus di luar range minimal selama ini sebelum rebalance (hindari bolak-balik). */
  outOfRangeDwellMinutes: 30,
  /** near_edge: rebalance kalau bin aktif masuk 10% terluar dari range. */
  nearEdgeFraction: 0.1,
  /** compound kalau fee terkumpul >= max(minUsd, biaya tx x multiple). */
  compoundMinUsd: 3,
  compoundTxMultiple: 20,
  /** perkiraan biaya transaksi Solana per aksi termasuk priority fee (USD). */
  txUsdPerAction: 0.02,
} as const;
