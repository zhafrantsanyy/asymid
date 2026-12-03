/**
 * Izin keeper untuk brankas ASYM (program `programs/asym-vault`).
 *
 * Model non-custodial di Solana:
 * - Setiap member punya brankas sendiri (PDA program asym-vault). Token & posisi DLMM dimiliki brankas,
 *   dan hanya member yang bisa menarik dana keluar dari brankas.
 * - Agent memegang kunci "keeper". Keeper TIDAK punya instruksi transfer. Satu-satunya yang bisa ia lakukan
 *   adalah meminta brankas memanggil instruksi Meteora DLMM tertentu, dengan aturan akun yang ketat.
 * - Member bisa mencabut keeper kapan saja, dan izin keeper punya tanggal kedaluwarsa.
 *
 * Tabel di bawah SAMA dengan yang ditulis di program Rust (programs/asym-vault/src/lib.rs).
 * File ini adalah cermin off-chain: Agent memeriksa rencananya sendiri sebelum mengirim, dan tes membuktikan
 * bahwa rencana "jahat" ditolak. Penjaga sesungguhnya tetap program on-chain.
 */
import { DLMM_PROGRAM_ID } from '../dlmm/config.ts';

export type DlmmIx =
  | 'initialize_position2'
  | 'add_liquidity_by_strategy2'
  | 'remove_liquidity_by_range2'
  | 'claim_fee2'
  | 'close_position2'
  | 'swap2'
  | 'rebalance_liquidity';

export interface IxRule {
  /** 8 byte pertama data instruksi (Anchor discriminator), dari IDL @meteora-ag/dlmm@1.9.14. */
  discriminator: readonly number[];
  /** akun yang harus = brankas (penanda tangan lewat PDA). */
  authority: number;
  /** akun posisi DLMM: pemiliknya wajib brankas (mencegah keeper memakai posisi milik orang lain). */
  position?: number;
  /** akun lb_pair (pool) yang harus ada di whitelist brankas. null = instruksi tanpa lb_pair. */
  lbPair: number | null;
  /** akun token yang menerima/mengirim dana: wajib token account milik brankas. */
  vaultTokenAccounts: number[];
  /** akun yang membayar rent: wajib keeper (keeper menalangi rent, bukan dana member). */
  payer?: number;
  /** penerima rent saat posisi ditutup: wajib brankas atau member. */
  rentReceiver?: number;
  /** host_fee_in pada swap: wajib kosong (= program DLMM) supaya tidak ada fee yang bocor ke pihak lain. */
  hostFee?: number;
  /** jumlah akun minimal yang diharapkan. */
  minAccounts: number;
}

export const DLMM_RULES: Record<DlmmIx, IxRule> = {
  initialize_position2: { discriminator: [143, 19, 242, 145, 213, 15, 104, 115], authority: 3, lbPair: 2, vaultTokenAccounts: [], payer: 0, minAccounts: 7 },
  add_liquidity_by_strategy2: { discriminator: [3, 221, 149, 218, 111, 141, 118, 213], authority: 9, position: 0, lbPair: 1, vaultTokenAccounts: [3, 4], minAccounts: 14 },
  remove_liquidity_by_range2: { discriminator: [204, 2, 195, 145, 53, 145, 145, 205], authority: 9, position: 0, lbPair: 1, vaultTokenAccounts: [3, 4], minAccounts: 15 },
  claim_fee2: { discriminator: [112, 191, 101, 171, 28, 144, 127, 187], authority: 2, position: 1, lbPair: 0, vaultTokenAccounts: [5, 6], minAccounts: 14 },
  close_position2: { discriminator: [174, 90, 35, 115, 186, 40, 147, 226], authority: 1, position: 0, lbPair: null, vaultTokenAccounts: [], rentReceiver: 2, minAccounts: 5 },
  swap2: { discriminator: [65, 75, 63, 76, 235, 91, 91, 136], authority: 10, lbPair: 0, vaultTokenAccounts: [4, 5], hostFee: 9, minAccounts: 16 },
  rebalance_liquidity: { discriminator: [92, 4, 176, 193, 119, 185, 83, 9], authority: 9, position: 0, lbPair: 1, vaultTokenAccounts: [3, 4], payer: 10, minAccounts: 17 },
};

export interface VaultState {
  vault: string;
  member: string;
  keeper: string;
  keeperExpiresAt: Date;
  revokedAt: Date | null;
  allowedPairs: string[];
}

/** Satu panggilan CPI yang diminta keeper. `accounts` = urutan akun sesuai IDL DLMM. */
export interface KeeperIx {
  program: string;
  ix: DlmmIx;
  accounts: string[];
  /** khusus swap2: batas minimum hasil swap (dalam unit token). */
  minAmountOut?: number;
}

export interface CheckContext {
  now: Date;
  signer: string;
  /** pemilik setiap token account (diambil dari data akun di chain). */
  tokenOwner: (account: string) => string | undefined;
  /** pemilik setiap posisi DLMM (field owner di akun PositionV2). Posisi baru (belum ada) -> undefined. */
  positionOwner?: (account: string) => string | undefined;
}

export type Verdict = { ok: true } | { ok: false; reason: string };
const deny = (reason: string): Verdict => ({ ok: false, reason });

/** Semua yang tidak secara eksplisit diizinkan, ditolak. */
export function checkKeeperIx(v: VaultState, k: KeeperIx, c: CheckContext): Verdict {
  if (c.signer !== v.keeper) return deny('Penanda tangan bukan keeper brankas ini');
  if (v.revokedAt !== null) return deny('Izin keeper sudah dicabut');
  if (c.now >= v.keeperExpiresAt) return deny('Izin keeper sudah kedaluwarsa');
  if (k.program !== DLMM_PROGRAM_ID) return deny('Hanya program Meteora DLMM yang boleh dipanggil');

  const rule = (DLMM_RULES as Record<string, IxRule | undefined>)[k.ix];
  if (!rule) return deny(`Instruksi ${k.ix} tidak diizinkan`);
  if (k.accounts.length < rule.minAccounts) return deny('Daftar akun tidak lengkap');

  if (k.accounts[rule.authority] !== v.vault) return deny('Otoritas posisi harus brankas member');
  if (rule.position !== undefined && c.positionOwner && c.positionOwner(k.accounts[rule.position]) !== v.vault) {
    return deny('Posisi DLMM harus milik brankas member');
  }
  if (rule.lbPair !== null && !v.allowedPairs.includes(k.accounts[rule.lbPair])) return deny('Pool tidak ada di whitelist brankas');
  for (const i of rule.vaultTokenAccounts) {
    if (c.tokenOwner(k.accounts[i]) !== v.vault) return deny('Token hanya boleh keluar-masuk akun milik brankas');
  }
  if (rule.payer !== undefined && k.accounts[rule.payer] !== v.keeper) return deny('Rent harus dibayar keeper, bukan dari dana member');
  if (rule.rentReceiver !== undefined) {
    const r = k.accounts[rule.rentReceiver];
    if (r !== v.vault && r !== v.member) return deny('Pengembalian rent harus ke brankas atau member');
  }
  if (rule.hostFee !== undefined && k.accounts[rule.hostFee] !== DLMM_PROGRAM_ID) return deny('Swap tidak boleh mengirim fee ke pihak lain');
  if (k.ix === 'swap2' && !(k.minAmountOut !== undefined && k.minAmountOut > 0)) return deny('Swap tanpa batas slippage ditolak');
  return { ok: true };
}

export function checkKeeperPlan(v: VaultState, plan: KeeperIx[], c: CheckContext): Verdict {
  for (const k of plan) {
    const r = checkKeeperIx(v, k, c);
    if (!r.ok) return { ok: false, reason: `${k.ix}: ${r.reason}` };
  }
  return { ok: true };
}

/** Untuk ditampilkan ke member: apa yang boleh dan tidak boleh dilakukan Agent. */
export const PERMISSION_SUMMARY = {
  boleh: [
    'Membuka posisi LP di pool yang kamu pilih, atas nama brankasmu',
    'Menambah, menarik, dan memindahkan likuiditas (rebalance)',
    'Mengambil fee dan memasukkannya kembali ke posisi',
    'Menukar SOL/USDC di pool yang sama untuk menyeimbangkan posisi',
  ],
  tidakPernahBoleh: [
    'Mengirim token ke alamat lain (keeper tidak punya instruksi transfer)',
    'Menarik dana dari brankas (hanya kamu yang bisa)',
    'Memakai pool di luar whitelist',
    'Memanggil program selain Meteora DLMM',
  ],
} as const;
