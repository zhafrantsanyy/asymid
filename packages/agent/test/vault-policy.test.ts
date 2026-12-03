import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DLMM_PROGRAM_ID } from '../src/dlmm/config.ts';
import { simAccounts } from '../src/sim/simulate.ts';
import { planCompound, planExit, planOpen, planRebalance, ixSwap, ixClaimFee, ixClosePosition, ixRemoveAll, type VaultAccounts } from '../src/vault/plan.ts';
import { checkKeeperIx, checkKeeperPlan, DLMM_RULES, type KeeperIx, type VaultState } from '../src/vault/policy.ts';

const NOW = new Date('2026-12-05T00:00:00Z');
const MEMBER = 'Member11111111111111111111111111111111111111';
const ATTACKER = 'Attacker111111111111111111111111111111111111';
const ATTACKER_POSITION = 'AttackerPosition111111111111111111111111111';
const ATTACKER_TOKEN = 'AttackerToken11111111111111111111111111111111';

function setup() {
  const { vault, accounts } = simAccounts(MEMBER);
  vault.keeperExpiresAt = new Date('2026-12-31T00:00:00Z');
  const owners = new Map([[accounts.vaultTokenX, accounts.vault], [accounts.vaultTokenY, accounts.vault], [ATTACKER_TOKEN, ATTACKER]]);
  const positions = new Map([[accounts.position, accounts.vault], [ATTACKER_POSITION, ATTACKER]]);
  const ctx = { now: NOW, signer: accounts.keeper, tokenOwner: (k: string) => owners.get(k), positionOwner: (k: string) => positions.get(k) };
  return { vault, a: accounts, ctx };
}

const clone = (k: KeeperIx): KeeperIx => ({ ...k, accounts: [...k.accounts] });

test('semua rencana Agent sendiri lolos izin brankas', () => {
  const { vault, a, ctx } = setup();
  for (const plan of [planOpen(a), planRebalance(a, { xToY: true, minAmountOut: 10 }), planCompound(a), planExit(a)]) {
    assert.deepEqual(checkKeeperPlan(vault, plan, ctx), { ok: true });
  }
});

test('menarik likuiditas atau fee ke token account penyerang ditolak', () => {
  const { vault, a, ctx } = setup();
  for (const ix of [ixRemoveAll(a), ixClaimFee(a), ixSwap(a, true, 10)]) {
    const bad = clone(ix);
    bad.accounts[DLMM_RULES[ix.ix].vaultTokenAccounts[0]] = ATTACKER_TOKEN;
    assert.equal(checkKeeperIx(vault, bad, ctx).ok, false, ix.ix);
  }
});

test('posisi atas nama orang lain, atau pool di luar whitelist, ditolak', () => {
  const { vault, a, ctx } = setup();
  const [init] = planOpen(a);
  const otherOwner = clone(init); otherOwner.accounts[3] = ATTACKER;
  assert.equal(checkKeeperIx(vault, otherOwner, ctx).ok, false);
  const otherPool: VaultAccounts = { ...a, lbPair: 'ScamPool11111111111111111111111111111111111' };
  assert.deepEqual(checkKeeperPlan(vault, planCompound(otherPool), ctx), { ok: false, reason: 'claim_fee2: Pool tidak ada di whitelist brankas' });
});

test('memakai posisi milik orang lain (meski brankas dijadikan operator) ditolak', () => {
  const { vault, a, ctx } = setup();
  for (const ix of [ixRemoveAll(a), ixClaimFee(a), ixClosePosition(a)]) {
    const bad = clone(ix);
    bad.accounts[DLMM_RULES[ix.ix].position!] = ATTACKER_POSITION;
    assert.deepEqual(checkKeeperIx(vault, bad, ctx), { ok: false, reason: 'Posisi DLMM harus milik brankas member' }, ix.ix);
  }
});

test('rent posisi tidak boleh dikembalikan ke penyerang, dan tidak boleh dibayar dari dana member', () => {
  const { vault, a, ctx } = setup();
  const close = clone(ixClosePosition(a)); close.accounts[2] = ATTACKER;
  assert.equal(checkKeeperIx(vault, close, ctx).ok, false);
  const [init] = planOpen(a);
  const payer = clone(init); payer.accounts[0] = a.vault;
  assert.equal(checkKeeperIx(vault, payer, ctx).ok, false);
});

test('swap tanpa batas slippage atau dengan host fee ke pihak lain ditolak', () => {
  const { vault, a, ctx } = setup();
  assert.equal(checkKeeperIx(vault, ixSwap(a, true, 0), ctx).ok, false);
  const host = clone(ixSwap(a, true, 10)); host.accounts[9] = ATTACKER_TOKEN;
  assert.equal(checkKeeperIx(vault, host, ctx).ok, false);
});

test('program lain dan instruksi DLMM di luar daftar ditolak', () => {
  const { vault, a, ctx } = setup();
  const other = { ...ixClaimFee(a), program: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' };
  assert.equal(checkKeeperIx(vault, other, ctx).ok, false);
  const notListed = { ...ixClaimFee(a), ix: 'withdraw_protocol_fee' } as unknown as KeeperIx;
  assert.equal(checkKeeperIx(vault, notListed, ctx).ok, false);
  assert.equal(other.program !== DLMM_PROGRAM_ID, true);
});

test('bukan keeper, izin dicabut, atau kedaluwarsa: semua ditolak', () => {
  const { vault, a, ctx } = setup();
  const ix = ixClaimFee(a);
  assert.equal(checkKeeperIx(vault, ix, { ...ctx, signer: ATTACKER }).ok, false);
  assert.equal(checkKeeperIx(vault, ix, { ...ctx, now: new Date('2027-01-01') }).ok, false);
  const revoked: VaultState = { ...vault, revokedAt: NOW };
  assert.deepEqual(checkKeeperIx(revoked, ix, ctx), { ok: false, reason: 'Izin keeper sudah dicabut' });
});

test('discriminator unik untuk setiap instruksi', () => {
  const ds = Object.values(DLMM_RULES).map((r) => r.discriminator.join(','));
  assert.equal(new Set(ds).size, ds.length);
  assert.ok(Object.values(DLMM_RULES).every((r) => r.discriminator.length === 8));
});
