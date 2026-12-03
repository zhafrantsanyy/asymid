/**
 * Teks notifikasi untuk WhatsApp / Telegram. Bahasa sehari-hari, angka dalam Rupiah.
 * Pengiriman (bot Telegram / WhatsApp Business API) dipasang nanti; di sini hanya isi pesannya.
 */
import { formatIdr, formatIdrSigned, formatPct, pnlIdr } from './money.ts';
import type { AgentEvent } from './types.ts';

export type Channel = 'telegram' | 'whatsapp';

/** Telegram memakai *tebal* dengan MarkdownV2 yang rewel; kita pakai teks polos supaya aman di dua kanal. */
const HEADER: Record<AgentEvent['kind'], string> = {
  opened: '🟢 Posisi LP dibuka',
  rebalanced: '🔄 Range dipindah',
  compounded: '➕ Fee ditambahkan ke posisi',
  stopped: '🛑 Agent berhenti',
  alert: '⚠️ Perlu perhatian',
  paused: '⏸️ Agent dijeda',
};

export function eventMessage(e: AgentEvent, ctx: { pair: string; usdIdr: number }): string {
  const lines = [`${HEADER[e.kind]} · ${ctx.pair}`, e.message];
  const cost = e.data.cost_usd;
  if (typeof cost === 'number' && cost > 0) lines.push(`Biaya: ${formatIdr(cost * ctx.usdIdr)}`);
  lines.push('Dana tetap di brankas kamu. Cek detail di app ASYM.');
  return lines.join('\n');
}

/** Ringkasan harian: satu pesan pendek, cocok untuk WA. */
export function dailySummary(o: {
  pair: string; capitalUsd: number; valueUsd: number; feesUsd: number; hodlUsd: number;
  usdIdr: number; inRange: boolean; rebalancesToday: number;
}): string {
  const p = pnlIdr(o);
  return [
    `📊 Ringkasan hari ini · ${o.pair}`,
    `Modal: ${formatIdr(p.modalIdr)}`,
    `Nilai sekarang: ${formatIdr(p.nilaiIdr)} (${formatIdrSigned(p.untungRugiIdr)}, ${formatPct(p.untungRugiPct)})`,
    `Fee terkumpul: ${formatIdr(p.feeIdr)}`,
    `Dibanding simpan saja: ${formatIdrSigned(p.vsSimpanSajaIdr)}`,
    `Status: ${o.inRange ? 'di dalam range, sedang mengumpulkan fee' : 'di luar range'}${o.rebalancesToday ? `, ${o.rebalancesToday}x rebalance` : ''}`,
  ].join('\n');
}
