/**
 * Executor = bagian yang benar-benar "mengirim" panggilan.
 *
 * - PaperExecutor: tidak mengirim apa pun, hanya mencatat. Dipakai mode simulasi.
 * - TestnetExecutor: nanti mengirim UserOperation (ERC-4337) bertanda tangan session key ke testnet.
 *   Sengaja belum diaktifkan dan selalu menolak chain mainnet.
 */
import { assertTestnet } from './config.ts';
import type { Call } from './policy.ts';

export interface ExecResult { ref: string; simulated: boolean }

export interface Executor {
  readonly chainId: number;
  readonly simulated: boolean;
  execute(calls: Call[], label: string): Promise<ExecResult>;
}

export class PaperExecutor implements Executor {
  readonly simulated = true;
  readonly chainId: number;
  readonly log: { label: string; calls: Call[] }[] = [];
  constructor(chainId: number) { this.chainId = chainId; }
  async execute(calls: Call[], label: string): Promise<ExecResult> {
    this.log.push({ label, calls });
    return { ref: `paper:${this.log.length}`, simulated: true };
  }
}

export class TestnetExecutor implements Executor {
  readonly simulated = false;
  readonly chainId: number;
  constructor(chainId: number) {
    assertTestnet(chainId);
    this.chainId = chainId;
  }
  async execute(_calls: Call[], _label: string): Promise<ExecResult> {
    assertTestnet(this.chainId);
    // Fase berikutnya: kirim satu UserOperation berisi semua calls lewat bundler testnet,
    // ditandatangani session key (bukan kunci member). Lihat docs/agent/ARSITEKTUR.md.
    throw new Error('TestnetExecutor belum diaktifkan. Fase ini simulasi saja.');
  }
}
