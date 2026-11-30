/**
 * Mengubah keputusan Agent menjadi daftar panggilan kontrak (calldata) Uniswap v3.
 * Semua hasil panggilan ini wajib lolos `validateCall` sebelum dikirim.
 */
import { encodeFunctionData, maxUint128, parseUnits, type Address } from 'viem';
import { erc20Abi, positionManagerAbi, swapRouterAbi } from './abis.ts';
import type { PoolSpec } from './config.ts';
import type { Call, SessionPermission } from './policy.ts';
import type { Range } from './v3math.ts';

const toUnits = (amount: number, decimals: number): bigint =>
  amount <= 0 ? 0n : parseUnits(amount.toFixed(Math.min(decimals, 12)), decimals);

const minOut = (amount: bigint, slippageBps: number) => (amount * BigInt(10_000 - slippageBps)) / 10_000n;

/** Likuiditas versi kontrak (uint128) dari likuiditas versi "manusia". */
export function rawLiquidity(liquidity: number, pool: PoolSpec): bigint {
  const scaled = liquidity * Math.pow(10, (pool.token0.decimals + pool.token1.decimals) / 2);
  return BigInt(Math.floor(scaled));
}

function deadline(now: Date, seconds: number): bigint {
  return BigInt(Math.floor(now.getTime() / 1000) + seconds);
}

const call = (to: Address, data: `0x${string}`): Call => ({ to, data, value: 0n });

function approve(token: Address, spender: Address, amount: bigint): Call {
  return call(token, encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [spender, amount] }));
}

export interface Amounts { amount0: number; amount1: number }

export function planMint(perm: SessionPermission, pool: PoolSpec, range: Range, amounts: Amounts, slippageBps: number, now: Date): Call[] {
  const a0 = toUnits(amounts.amount0, pool.token0.decimals);
  const a1 = toUnits(amounts.amount1, pool.token1.decimals);
  return [
    approve(pool.token0.address, perm.positionManager, a0),
    approve(pool.token1.address, perm.positionManager, a1),
    call(perm.positionManager, encodeFunctionData({
      abi: positionManagerAbi, functionName: 'mint',
      args: [{
        token0: pool.token0.address, token1: pool.token1.address, fee: pool.feeBps * 100,
        tickLower: range.tickLower, tickUpper: range.tickUpper,
        amount0Desired: a0, amount1Desired: a1,
        amount0Min: minOut(a0, slippageBps), amount1Min: minOut(a1, slippageBps),
        recipient: perm.account, deadline: deadline(now, 600),
      }],
    })),
  ];
}

/** Tarik semua likuiditas + fee ke wallet member, lalu hapus NFT kosong. Dipakai untuk rebalance & stop. */
export function planExit(perm: SessionPermission, pool: PoolSpec, tokenId: bigint, liquidity: number, expected: Amounts, slippageBps: number, now: Date): Call[] {
  return [
    call(perm.positionManager, encodeFunctionData({
      abi: positionManagerAbi, functionName: 'decreaseLiquidity',
      args: [{
        tokenId, liquidity: rawLiquidity(liquidity, pool),
        amount0Min: minOut(toUnits(expected.amount0, pool.token0.decimals), slippageBps),
        amount1Min: minOut(toUnits(expected.amount1, pool.token1.decimals), slippageBps),
        deadline: deadline(now, 600),
      }],
    })),
    call(perm.positionManager, encodeFunctionData({
      abi: positionManagerAbi, functionName: 'collect',
      args: [{ tokenId, recipient: perm.account, amount0Max: maxUint128, amount1Max: maxUint128 }],
    })),
    call(perm.positionManager, encodeFunctionData({ abi: positionManagerAbi, functionName: 'burn', args: [tokenId] })),
  ];
}

/**
 * Hitung swap supaya dua token sesuai rasio range baru.
 * zeroForOne = jual token0 (mis. ETH) untuk token1 (mis. USDC).
 */
export function swapForRange(have: Amounts, price: number, target: Amounts): { zeroForOne: boolean; amountIn: number; expectedOut: number } {
  const value = have.amount0 * price + have.amount1;
  const tv = target.amount0 * price + target.amount1;
  const want0 = tv > 0 ? (target.amount0 * value) / tv : 0;
  if (have.amount0 > want0) {
    const amountIn = have.amount0 - want0;
    return { zeroForOne: true, amountIn, expectedOut: amountIn * price };
  }
  const amountIn = (want0 - have.amount0) * price;
  return { zeroForOne: false, amountIn, expectedOut: amountIn / price };
}

export function planSwap(perm: SessionPermission, pool: PoolSpec, swap: { zeroForOne: boolean; amountIn: number; expectedOut: number }, slippageBps: number): Call[] {
  if (swap.amountIn <= 0) return [];
  const [tIn, tOut] = swap.zeroForOne ? [pool.token0, pool.token1] : [pool.token1, pool.token0];
  const amountIn = toUnits(swap.amountIn, tIn.decimals);
  const expected = toUnits(swap.expectedOut * (1 - pool.feeBps / 10_000), tOut.decimals);
  const amountOutMinimum = minOut(expected, slippageBps);
  if (amountIn === 0n || amountOutMinimum === 0n) return [];
  return [
    approve(tIn.address, perm.swapRouter, amountIn),
    call(perm.swapRouter, encodeFunctionData({
      abi: swapRouterAbi, functionName: 'exactInputSingle',
      args: [{ tokenIn: tIn.address, tokenOut: tOut.address, fee: pool.feeBps * 100, recipient: perm.account, amountIn, amountOutMinimum, sqrtPriceLimitX96: 0n }],
    })),
  ];
}

/** Ambil fee lalu masukkan lagi ke posisi yang sama. */
export function planCompound(perm: SessionPermission, pool: PoolSpec, tokenId: bigint, fees: Amounts, slippageBps: number, now: Date): Call[] {
  const a0 = toUnits(fees.amount0, pool.token0.decimals);
  const a1 = toUnits(fees.amount1, pool.token1.decimals);
  return [
    call(perm.positionManager, encodeFunctionData({
      abi: positionManagerAbi, functionName: 'collect',
      args: [{ tokenId, recipient: perm.account, amount0Max: maxUint128, amount1Max: maxUint128 }],
    })),
    approve(pool.token0.address, perm.positionManager, a0),
    approve(pool.token1.address, perm.positionManager, a1),
    call(perm.positionManager, encodeFunctionData({
      abi: positionManagerAbi, functionName: 'increaseLiquidity',
      args: [{ tokenId, amount0Desired: a0, amount1Desired: a1, amount0Min: minOut(a0, slippageBps), amount1Min: minOut(a1, slippageBps), deadline: deadline(now, 600) }],
    })),
  ];
}
