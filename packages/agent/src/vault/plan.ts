/**
 * Menyusun daftar panggilan keeper -> DLMM untuk setiap keputusan Agent.
 * Urutan akun mengikuti IDL DLMM (@meteora-ag/dlmm@1.9.14). Saat devnet aktif, akun-akun pool
 * (reserve, mint, bitmap, oracle) diisi dari SDK; di simulasi diisi placeholder.
 */
import { DLMM_PROGRAM_ID } from '../dlmm/config.ts';
import type { KeeperIx } from './policy.ts';

export interface VaultAccounts {
  vault: string;
  member: string;
  keeper: string;
  vaultTokenX: string;
  vaultTokenY: string;
  lbPair: string;
  position: string;
  /** akun pool lain (reserve, mint, oracle, program token, dsb.). */
  pool: { reserveX: string; reserveY: string; mintX: string; mintY: string; oracle: string; tokenProgram: string; memo: string; eventAuthority: string; system: string };
}

const NONE = DLMM_PROGRAM_ID; // akun opsional kosong di Anchor = program id

export function ixInitPosition(a: VaultAccounts): KeeperIx {
  return { program: DLMM_PROGRAM_ID, ix: 'initialize_position2', accounts: [a.keeper, a.position, a.lbPair, a.vault, a.pool.system, a.pool.eventAuthority, DLMM_PROGRAM_ID] };
}

export function ixAddLiquidity(a: VaultAccounts): KeeperIx {
  const p = a.pool;
  return { program: DLMM_PROGRAM_ID, ix: 'add_liquidity_by_strategy2', accounts: [
    a.position, a.lbPair, NONE, a.vaultTokenX, a.vaultTokenY, p.reserveX, p.reserveY, p.mintX, p.mintY, a.vault, p.tokenProgram, p.tokenProgram, p.eventAuthority, DLMM_PROGRAM_ID,
  ] };
}

export function ixRemoveAll(a: VaultAccounts): KeeperIx {
  const p = a.pool;
  return { program: DLMM_PROGRAM_ID, ix: 'remove_liquidity_by_range2', accounts: [
    a.position, a.lbPair, NONE, a.vaultTokenX, a.vaultTokenY, p.reserveX, p.reserveY, p.mintX, p.mintY, a.vault, p.tokenProgram, p.tokenProgram, p.memo, p.eventAuthority, DLMM_PROGRAM_ID,
  ] };
}

export function ixClaimFee(a: VaultAccounts): KeeperIx {
  const p = a.pool;
  return { program: DLMM_PROGRAM_ID, ix: 'claim_fee2', accounts: [
    a.lbPair, a.position, a.vault, p.reserveX, p.reserveY, a.vaultTokenX, a.vaultTokenY, p.mintX, p.mintY, p.tokenProgram, p.tokenProgram, p.memo, p.eventAuthority, DLMM_PROGRAM_ID,
  ] };
}

export function ixClosePosition(a: VaultAccounts): KeeperIx {
  return { program: DLMM_PROGRAM_ID, ix: 'close_position2', accounts: [a.position, a.vault, a.vault, a.pool.eventAuthority, DLMM_PROGRAM_ID] };
}

export function ixSwap(a: VaultAccounts, xToY: boolean, minAmountOut: number): KeeperIx {
  const p = a.pool;
  const [tin, tout] = xToY ? [a.vaultTokenX, a.vaultTokenY] : [a.vaultTokenY, a.vaultTokenX];
  return { program: DLMM_PROGRAM_ID, ix: 'swap2', minAmountOut, accounts: [
    a.lbPair, NONE, p.reserveX, p.reserveY, tin, tout, p.mintX, p.mintY, p.oracle, NONE, a.vault, p.tokenProgram, p.tokenProgram, p.memo, p.eventAuthority, DLMM_PROGRAM_ID,
  ] };
}

/** Rebalance dalam SATU instruksi DLMM: tarik, geser range, tambah ulang, ambil fee. Posisi yang sama, rent tidak berputar. */
export function ixRebalance(a: VaultAccounts): KeeperIx {
  const p = a.pool;
  return { program: DLMM_PROGRAM_ID, ix: 'rebalance_liquidity', accounts: [
    a.position, a.lbPair, NONE, a.vaultTokenX, a.vaultTokenY, p.reserveX, p.reserveY, p.mintX, p.mintY, a.vault, a.keeper, p.tokenProgram, p.tokenProgram, p.memo, p.system, p.eventAuthority, DLMM_PROGRAM_ID,
  ] };
}

export const planOpen = (a: VaultAccounts) => [ixInitPosition(a), ixAddLiquidity(a)];
export const planRebalance = (a: VaultAccounts, swap?: { xToY: boolean; minAmountOut: number }) =>
  [...(swap ? [ixSwap(a, swap.xToY, swap.minAmountOut)] : []), ixRebalance(a)];
export const planCompound = (a: VaultAccounts) => [ixClaimFee(a), ixAddLiquidity(a)];
/** Berhenti: semua kembali ke brankas (bukan ke ASYM). Member menarik dari brankas sendiri. */
export const planExit = (a: VaultAccounts) => [ixRemoveAll(a), ixClaimFee(a), ixClosePosition(a)];
