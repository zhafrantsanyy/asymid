/**
 * Izin terbatas (session permission) untuk Agent.
 *
 * Model non-custodial:
 * - Dana dan posisi LP (NFT) selalu ada di smart wallet milik member.
 * - Agent hanya memegang "session key": kunci yang oleh smart wallet diizinkan memanggil
 *   daftar fungsi tertentu, dengan aturan argumen tertentu, sampai tanggal tertentu.
 * - Member bisa mencabut session key kapan saja dari wallet-nya sendiri.
 *
 * File ini berisi dua hal:
 * 1. `buildPermission`  -> definisi izin (yang nanti dipasang sebagai policy di modul smart wallet).
 * 2. `validateCall`     -> pemeriksa off-chain yang menolak transaksi di luar izin SEBELUM dikirim.
 *    Ini lapis kedua. Lapis pertama tetap aturan on-chain di smart wallet.
 */
import { decodeFunctionData, getAddress, isAddressEqual, toFunctionSelector, type Address, type Hex } from 'viem';
import { erc20Abi, positionManagerAbi, swapRouterAbi } from './abis.ts';
import { ENGINE_DEFAULTS, type PoolSpec, type ProtocolDeployment } from './config.ts';

export interface SessionPermission {
  chainId: number;
  /** smart wallet milik member. Semua hasil (token, NFT) wajib kembali ke sini. */
  account: Address;
  /** alamat session key milik Agent. */
  sessionKey: Address;
  validAfter: Date;
  validUntil: Date;
  revokedAt: Date | null;
  positionManager: Address;
  swapRouter: Address;
  pools: { token0: Address; token1: Address; fee: number }[];
  maxSlippageBps: number;
  maxDeadlineSeconds: number;
}

export interface Call { to: Address; data: Hex; value: bigint }

export type Verdict = { ok: true; fn: string } | { ok: false; reason: string };

export function buildPermission(opts: {
  chainId: number;
  account: Address;
  sessionKey: Address;
  protocol: ProtocolDeployment;
  pools: PoolSpec[];
  days: 7 | 30 | 90;
  maxSlippageBps: number;
  now?: Date;
}): SessionPermission {
  if (opts.protocol.chainId !== opts.chainId) throw new Error('Protokol dan chain tidak cocok');
  const now = opts.now ?? new Date();
  return {
    chainId: opts.chainId,
    account: getAddress(opts.account),
    sessionKey: getAddress(opts.sessionKey),
    validAfter: now,
    validUntil: new Date(now.getTime() + opts.days * 86_400_000),
    revokedAt: null,
    positionManager: getAddress(opts.protocol.positionManager),
    swapRouter: getAddress(opts.protocol.swapRouter),
    pools: opts.pools.map((p) => ({ token0: getAddress(p.token0.address), token1: getAddress(p.token1.address), fee: p.feeBps * 100 })),
    maxSlippageBps: opts.maxSlippageBps,
    maxDeadlineSeconds: ENGINE_DEFAULTS.txDeadlineSeconds,
  };
}

export function isPermissionActive(perm: SessionPermission, now: Date): boolean {
  return perm.revokedAt === null && now >= perm.validAfter && now < perm.validUntil;
}

const deny = (reason: string): Verdict => ({ ok: false, reason });

function poolAllowed(perm: SessionPermission, a: Address, b: Address, fee: number): boolean {
  return perm.pools.some((p) => p.fee === fee &&
    ((isAddressEqual(p.token0, a) && isAddressEqual(p.token1, b)) || (isAddressEqual(p.token0, b) && isAddressEqual(p.token1, a))));
}

function tokenAllowed(perm: SessionPermission, t: Address): boolean {
  return perm.pools.some((p) => isAddressEqual(p.token0, t) || isAddressEqual(p.token1, t));
}

function deadlineOk(perm: SessionPermission, deadline: bigint, now: Date): boolean {
  const nowS = BigInt(Math.floor(now.getTime() / 1000));
  return deadline > nowS && deadline <= nowS + BigInt(perm.maxDeadlineSeconds);
}

/**
 * Periksa satu panggilan kontrak. Semua yang tidak secara eksplisit diizinkan, ditolak.
 *
 * `ownedTokenIds` = daftar NFT posisi milik wallet member. Wajib untuk increaseLiquidity, karena
 * di Uniswap v3 SIAPA PUN boleh menambah likuiditas ke tokenId mana pun. Tanpa cek ini, session key
 * bisa "menambahkan" dana member ke posisi milik orang lain. On-chain, aturan yang sama dipasang
 * sebagai policy kustom yang memeriksa positionManager.ownerOf(tokenId) == account.
 */
export function validateCall(perm: SessionPermission, call: Call, now: Date, ownedTokenIds: ReadonlySet<bigint> = new Set()): Verdict {
  if (perm.revokedAt !== null) return deny('Izin sudah dicabut');
  if (now < perm.validAfter || now >= perm.validUntil) return deny('Izin belum berlaku atau sudah habis');
  if (call.value !== 0n) return deny('Agent tidak boleh mengirim ETH/native token');

  const to = getAddress(call.to);

  if (isAddressEqual(to, perm.positionManager)) {
    let d;
    try { d = decodeFunctionData({ abi: positionManagerAbi, data: call.data }); } catch { return deny('Fungsi position manager tidak diizinkan'); }
    switch (d.functionName) {
      case 'mint': {
        const p = d.args[0];
        if (!poolAllowed(perm, p.token0, p.token1, p.fee)) return deny('Pool tidak ada di whitelist');
        if (!isAddressEqual(p.recipient, perm.account)) return deny('Posisi LP harus dimiliki wallet member');
        if (!deadlineOk(perm, p.deadline, now)) return deny('Deadline transaksi tidak wajar');
        return { ok: true, fn: 'mint' };
      }
      case 'increaseLiquidity': {
        if (!ownedTokenIds.has(d.args[0].tokenId)) return deny('Likuiditas hanya boleh ditambah ke posisi milik wallet member');
        if (!deadlineOk(perm, d.args[0].deadline, now)) return deny('Deadline transaksi tidak wajar');
        return { ok: true, fn: 'increaseLiquidity' };
      }
      case 'decreaseLiquidity': {
        if (!deadlineOk(perm, d.args[0].deadline, now)) return deny('Deadline transaksi tidak wajar');
        // Position manager sendiri memastikan tokenId milik msg.sender (= wallet member).
        return { ok: true, fn: 'decreaseLiquidity' };
      }
      case 'collect': {
        if (!isAddressEqual(d.args[0].recipient, perm.account)) return deny('Fee harus dikirim ke wallet member');
        return { ok: true, fn: 'collect' };
      }
      case 'burn':
        return { ok: true, fn: 'burn' };
    }
  }

  if (isAddressEqual(to, perm.swapRouter)) {
    let d;
    try { d = decodeFunctionData({ abi: swapRouterAbi, data: call.data }); } catch { return deny('Fungsi router tidak diizinkan'); }
    const p = d.args[0];
    if (!poolAllowed(perm, p.tokenIn, p.tokenOut, p.fee)) return deny('Swap di luar pool whitelist');
    if (!isAddressEqual(p.recipient, perm.account)) return deny('Hasil swap harus kembali ke wallet member');
    if (p.amountOutMinimum === 0n) return deny('Swap tanpa batas slippage ditolak');
    return { ok: true, fn: 'exactInputSingle' };
  }

  if (tokenAllowed(perm, to)) {
    let d;
    try { d = decodeFunctionData({ abi: erc20Abi, data: call.data }); } catch { return deny('Fungsi token tidak dikenal'); }
    if (d.functionName !== 'approve') return deny('Agent tidak boleh memindahkan token (transfer)');
    const spender = d.args[0];
    if (!isAddressEqual(spender, perm.positionManager) && !isAddressEqual(spender, perm.swapRouter)) {
      return deny('Approval hanya boleh ke kontrak whitelist');
    }
    return { ok: true, fn: 'approve' };
  }

  return deny('Kontrak tujuan tidak ada di whitelist');
}

export function validateCalls(perm: SessionPermission, calls: Call[], now: Date, ownedTokenIds: ReadonlySet<bigint> = new Set()): Verdict {
  for (const c of calls) {
    const v = validateCall(perm, c, now, ownedTokenIds);
    if (!v.ok) return v;
  }
  return { ok: true, fn: calls.length + ' panggilan' };
}

/**
 * Ringkasan izin dalam bentuk data, untuk (a) dipasang sebagai policy di modul session key
 * smart wallet, dan (b) ditampilkan ke member di halaman /agent.
 */
export function permissionManifest(perm: SessionPermission) {
  const sel = (abi: readonly unknown[], name: string) =>
    toFunctionSelector((abi as { type: string; name?: string }[]).find((x) => x.type === 'function' && x.name === name) as never);
  return {
    chainId: perm.chainId,
    account: perm.account,
    sessionKey: perm.sessionKey,
    validUntil: perm.validUntil.toISOString(),
    nativeValue: 'selalu 0',
    calls: [
      ...['mint', 'increaseLiquidity', 'decreaseLiquidity', 'collect', 'burn'].map((fn) => ({
        target: perm.positionManager, fn, selector: sel(positionManagerAbi, fn),
        rule: ({
          mint: 'pool whitelist, recipient = account',
          collect: 'recipient = account',
          increaseLiquidity: 'ownerOf(tokenId) = account (policy kustom)',
        } as Record<string, string>)[fn] ?? 'hanya posisi milik account (dicek kontrak Uniswap)',
      })),
      { target: perm.swapRouter, fn: 'exactInputSingle', selector: sel(swapRouterAbi, 'exactInputSingle'),
        rule: 'pool whitelist, recipient = account, amountOutMinimum > 0' },
      ...[...new Set(perm.pools.flatMap((p) => [p.token0, p.token1]))].map((t) => ({
        target: t, fn: 'approve', selector: sel(erc20Abi, 'approve'), rule: 'spender = position manager atau router',
      })),
    ],
    neverAllowed: ['transfer', 'transferFrom', 'NFT transfer / setApprovalForAll', 'multicall', 'kontrak di luar whitelist', 'kirim ETH'],
  };
}
