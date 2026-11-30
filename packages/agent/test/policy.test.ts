import assert from 'node:assert/strict';
import { test } from 'node:test';
import { encodeFunctionData, maxUint128, type Address } from 'viem';
import { erc20Abi, positionManagerAbi, swapRouterAbi } from '../src/abis.ts';
import { planCompound, planExit, planMint, planSwap } from '../src/actions.ts';
import { CHAINS, POOLS_BASE_SEPOLIA, TOKENS_BASE_SEPOLIA, UNISWAP_V3_BASE_SEPOLIA } from '../src/config.ts';
import { buildPermission, permissionManifest, validateCall, validateCalls, type Call } from '../src/policy.ts';
import { rangeForPool } from '../src/position.ts';

const NOW = new Date('2026-12-01T00:00:00Z');
const MEMBER: Address = '0x1111111111111111111111111111111111111111';
const ATTACKER: Address = '0x9999999999999999999999999999999999999999';
const pool = POOLS_BASE_SEPOLIA[0];
const NPM = UNISWAP_V3_BASE_SEPOLIA.positionManager;
const ROUTER = UNISWAP_V3_BASE_SEPOLIA.swapRouter;
const { WETH, USDC } = TOKENS_BASE_SEPOLIA;
const deadline = BigInt(NOW.getTime() / 1000 + 600);

const perm = () => buildPermission({
  chainId: CHAINS.baseSepolia.id, account: MEMBER, sessionKey: '0x2222222222222222222222222222222222222222',
  protocol: UNISWAP_V3_BASE_SEPOLIA, pools: [pool], days: 30, maxSlippageBps: 50, now: NOW,
});
const c = (to: Address, data: `0x${string}`, value = 0n): Call => ({ to, data, value });
const owned = new Set([7n]);

test('semua transaksi yang disusun Agent sendiri lolos izin', () => {
  const p = perm();
  const range = rangeForPool(pool, 3000, 10);
  const calls = [
    ...planMint(p, pool, range, { amount0: 0.2, amount1: 500 }, 50, NOW),
    ...planExit(p, pool, 7n, 1.5, { amount0: 0.1, amount1: 300 }, 50, NOW),
    ...planSwap(p, pool, { zeroForOne: true, amountIn: 0.05, expectedOut: 150 }, 50),
    ...planCompound(p, pool, 7n, { amount0: 0.001, amount1: 3 }, 50, NOW),
  ];
  assert.ok(calls.length >= 10);
  assert.deepEqual(validateCalls(p, calls, NOW, owned), { ok: true, fn: `${calls.length} panggilan` });
});

test('transfer token ke alamat lain selalu ditolak', () => {
  const v = validateCall(perm(), c(USDC.address, encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [ATTACKER, 1n] })), NOW);
  assert.equal(v.ok, false);
  const v2 = validateCall(perm(), c(WETH.address, encodeFunctionData({ abi: erc20Abi, functionName: 'transferFrom', args: [MEMBER, ATTACKER, 1n] })), NOW);
  assert.equal(v2.ok, false);
});

test('approve ke kontrak di luar whitelist ditolak', () => {
  const v = validateCall(perm(), c(USDC.address, encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [ATTACKER, 10n ** 30n] })), NOW);
  assert.deepEqual(v, { ok: false, reason: 'Approval hanya boleh ke kontrak whitelist' });
});

test('collect / swap / mint dengan penerima selain wallet member ditolak', () => {
  const p = perm();
  const collect = encodeFunctionData({ abi: positionManagerAbi, functionName: 'collect', args: [{ tokenId: 7n, recipient: ATTACKER, amount0Max: maxUint128, amount1Max: maxUint128 }] });
  assert.equal(validateCall(p, c(NPM, collect), NOW).ok, false);

  const swap = encodeFunctionData({ abi: swapRouterAbi, functionName: 'exactInputSingle', args: [{ tokenIn: WETH.address, tokenOut: USDC.address, fee: 500, recipient: ATTACKER, amountIn: 1n, amountOutMinimum: 1n, sqrtPriceLimitX96: 0n }] });
  assert.equal(validateCall(p, c(ROUTER, swap), NOW).ok, false);

  const mint = encodeFunctionData({ abi: positionManagerAbi, functionName: 'mint', args: [{ token0: WETH.address, token1: USDC.address, fee: 500, tickLower: -200000, tickUpper: -190000, amount0Desired: 1n, amount1Desired: 1n, amount0Min: 0n, amount1Min: 0n, recipient: ATTACKER, deadline }] });
  assert.equal(validateCall(p, c(NPM, mint), NOW).ok, false);
});

test('menambah likuiditas ke posisi milik orang lain ditolak', () => {
  const inc = encodeFunctionData({ abi: positionManagerAbi, functionName: 'increaseLiquidity', args: [{ tokenId: 666n, amount0Desired: 1n, amount1Desired: 1n, amount0Min: 0n, amount1Min: 0n, deadline }] });
  assert.equal(validateCall(perm(), c(NPM, inc), NOW, owned).ok, false);
});

test('pool di luar whitelist dan swap tanpa batas slippage ditolak', () => {
  const p = perm();
  const wrongFee = encodeFunctionData({ abi: swapRouterAbi, functionName: 'exactInputSingle', args: [{ tokenIn: WETH.address, tokenOut: USDC.address, fee: 3000, recipient: MEMBER, amountIn: 1n, amountOutMinimum: 1n, sqrtPriceLimitX96: 0n }] });
  assert.equal(validateCall(p, c(ROUTER, wrongFee), NOW).ok, false);
  const noMin = encodeFunctionData({ abi: swapRouterAbi, functionName: 'exactInputSingle', args: [{ tokenIn: WETH.address, tokenOut: USDC.address, fee: 500, recipient: MEMBER, amountIn: 1n, amountOutMinimum: 0n, sqrtPriceLimitX96: 0n }] });
  assert.equal(validateCall(p, c(ROUTER, noMin), NOW).ok, false);
});

test('kontrak tak dikenal, kirim ETH, dan fungsi NFT transfer ditolak', () => {
  const p = perm();
  const approveData = encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [NPM, 1n] });
  assert.equal(validateCall(p, c(ATTACKER, approveData), NOW).ok, false);
  assert.equal(validateCall(p, c(USDC.address, approveData, 1n), NOW).ok, false);
  // safeTransferFrom(address,address,uint256) pada position manager
  const nftTransfer = ('0x42842e0e' + MEMBER.slice(2).padStart(64, '0') + ATTACKER.slice(2).padStart(64, '0') + '7'.padStart(64, '0')) as `0x${string}`;
  assert.equal(validateCall(p, c(NPM, nftTransfer), NOW).ok, false);
});

test('izin yang dicabut atau kedaluwarsa menolak semuanya', () => {
  const approveData = encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [NPM, 1n] });
  const p = perm();
  assert.equal(validateCall(p, c(USDC.address, approveData), NOW).ok, true);
  assert.equal(validateCall(p, c(USDC.address, approveData), new Date(NOW.getTime() + 31 * 86_400_000)).ok, false);
  p.revokedAt = NOW;
  assert.deepEqual(validateCall(p, c(USDC.address, approveData), NOW), { ok: false, reason: 'Izin sudah dicabut' });
});

test('manifest izin mencantumkan hal yang tidak pernah diizinkan', () => {
  const m = permissionManifest(perm());
  assert.ok(m.neverAllowed.includes('transfer'));
  assert.ok(m.calls.every((x) => /^0x[0-9a-f]{8}$/.test(x.selector)));
  assert.ok(!m.calls.some((x) => x.fn === 'transfer'));
});
