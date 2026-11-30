/**
 * Konfigurasi jaringan & protokol yang boleh disentuh Agent.
 *
 * MVP: Base Sepolia (testnet Base) + Uniswap v3.
 * Jaringan mainnet sengaja TIDAK ada di daftar ini. Executor menolak chain apa pun
 * yang bukan testnet (lihat `assertTestnet`).
 *
 * Alamat kontrak di bawah diambil dari dokumentasi resmi Uniswap & Circle.
 * Uniswap: developers.uniswap.org/docs/protocols/v3/deployments/v3-base-deployments (dicek 30 Nov 2026).
 * Cek ulang on-chain sebelum transaksi testnet pertama.
 */
import type { Address } from 'viem';

export const CHAINS = {
  baseSepolia: { id: 84532, name: 'Base Sepolia', testnet: true },
  arbitrumSepolia: { id: 421614, name: 'Arbitrum Sepolia', testnet: true },
  local: { id: 31337, name: 'Anvil lokal', testnet: true },
} as const;

/** Satu-satunya chain id yang boleh dipakai executor di fase ini. */
export const TESTNET_CHAIN_IDS: ReadonlySet<number> = new Set(Object.values(CHAINS).map((c) => c.id));

export function assertTestnet(chainId: number): void {
  if (!TESTNET_CHAIN_IDS.has(chainId)) {
    throw new Error(`Chain ${chainId} bukan testnet. Fase ini hanya simulasi/testnet, tidak ada dana sungguhan.`);
  }
}

export interface ProtocolDeployment {
  chainId: number;
  dex: 'uniswap-v3';
  /** NonfungiblePositionManager: tempat posisi LP (NFT) dibuat, ditambah, ditarik. */
  positionManager: Address;
  /** SwapRouter02: dipakai saat rebalance untuk menyeimbangkan dua token. */
  swapRouter: Address;
  factory: Address;
}

export const UNISWAP_V3_BASE_SEPOLIA: ProtocolDeployment = {
  chainId: CHAINS.baseSepolia.id,
  dex: 'uniswap-v3',
  positionManager: '0x27F971cb582BF9E50F397e4d29a5C7A34f11faA2',
  swapRouter: '0x94cC0AaC535CCDB3C01d6787D6413C739ae12bc4',
  factory: '0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24',
};

export interface Token { symbol: string; address: Address; decimals: number }

export const TOKENS_BASE_SEPOLIA = {
  WETH: { symbol: 'WETH', address: '0x4200000000000000000000000000000000000006', decimals: 18 },
  USDC: { symbol: 'USDC', address: '0x036CbD53842c5426634e7929541eC2318f3dCF7e', decimals: 6 },
} as const satisfies Record<string, Token>;

export interface PoolSpec {
  pair: string;
  token0: Token;
  token1: Token;
  /** fee tier Uniswap dalam basis poin (5 = 0,05%). */
  feeBps: number;
  /** perkiraan APR fee untuk posisi full-range, dipakai model simulasi. Sengaja konservatif;
   *  dikalibrasi ulang dengan data pool asli sebelum angka simulasi ditunjukkan ke member. */
  baseFeeAprFullRange: number;
  /** volatilitas tahunan, dipakai generator harga simulasi. */
  annualVol: number;
}

/** Pool yang di-whitelist untuk MVP. Token0/token1 harus urut alamat (aturan Uniswap). */
export const POOLS_BASE_SEPOLIA: PoolSpec[] = [
  {
    pair: 'ETH/USDC',
    token0: TOKENS_BASE_SEPOLIA.WETH,
    token1: TOKENS_BASE_SEPOLIA.USDC,
    feeBps: 5,
    baseFeeAprFullRange: 0.015,
    annualVol: 0.65,
  },
];

export const TICK_SPACING: Record<number, number> = { 1: 1, 5: 10, 30: 60, 100: 200 };

/** Nilai default yang bukan bagian form member (bisa disetel tim). */
export const ENGINE_DEFAULTS = {
  /** harga harus di luar range minimal selama ini sebelum rebalance (hindari bolak-balik). */
  outOfRangeDwellMinutes: 30,
  /** near_edge: rebalance kalau harga masuk 10% terluar dari lebar range. */
  nearEdgeFraction: 0.1,
  /** compound kalau fee terkumpul >= max(minUsd, biaya gas x multiple). */
  compoundMinUsd: 5,
  compoundGasMultiple: 10,
  /** perkiraan biaya gas per aksi di L2 (USD). */
  gasUsdPerAction: 0.05,
  /** batas waktu transaksi (detik). */
  txDeadlineSeconds: 20 * 60,
} as const;
