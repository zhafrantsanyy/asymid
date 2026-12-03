/**
 * Executor = bagian yang benar-benar mengirim transaksi.
 *
 * - PaperExecutor: tidak mengirim apa pun, hanya mencatat. Dipakai mode simulasi.
 * - DevnetExecutor: nanti mengirim transaksi keeper -> program asym-vault -> Meteora DLMM di Solana devnet.
 *   Sengaja belum diaktifkan dan selalu menolak mainnet.
 */
import type { Network } from './core/types.ts';
import { assertDevnet } from './dlmm/config.ts';
import type { KeeperIx } from './vault/policy.ts';

export interface ExecResult { ref: string; simulated: boolean }

export interface Executor {
  readonly network: Network;
  readonly simulated: boolean;
  execute(plan: KeeperIx[], label: string): Promise<ExecResult>;
}

export class PaperExecutor implements Executor {
  readonly simulated = true;
  readonly network: Network = 'solana-devnet';
  readonly log: { label: string; plan: KeeperIx[] }[] = [];
  async execute(plan: KeeperIx[], label: string): Promise<ExecResult> {
    this.log.push({ label, plan });
    return { ref: `paper:${this.log.length}`, simulated: true };
  }
}

export class DevnetExecutor implements Executor {
  readonly simulated = false;
  readonly network: Network;
  constructor(network: Network) {
    assertDevnet(network);
    this.network = network;
  }
  async execute(_plan: KeeperIx[], _label: string): Promise<ExecResult> {
    assertDevnet(this.network);
    throw new Error('DevnetExecutor belum diaktifkan. Fase ini simulasi saja.');
  }
}
