/**
 * Uang dalam Rupiah. Member melihat P&L dalam Rupiah, bukan dolar atau SOL.
 * Kurs USD/IDR diberikan dari luar (sumber kurs dipilih nanti); fungsi di sini murni.
 */

export function usdToIdr(usd: number, usdIdr: number): number {
  return usd * usdIdr;
}

/** "Rp 1.250.000" / "-Rp 85.000". Dibulatkan ke rupiah terdekat. */
export function formatIdr(idr: number): string {
  const sign = idr < 0 ? '-' : '';
  const n = Math.round(Math.abs(idr)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}Rp ${n}`;
}

/** "+Rp 125.000" untuk untung, "-Rp 40.000" untuk rugi. */
export function formatIdrSigned(idr: number): string {
  return (idr > 0 ? '+' : '') + formatIdr(idr);
}

export function formatPct(pct: number, digits = 1): string {
  const s = pct.toFixed(digits).replace('.', ',');
  return (pct > 0 ? '+' : '') + s + '%';
}

export interface PnlIdr {
  modalIdr: number;
  nilaiIdr: number;
  untungRugiIdr: number;
  untungRugiPct: number;
  feeIdr: number;
  vsSimpanSajaIdr: number;
}

/**
 * Ringkasan P&L dalam Rupiah.
 * "vsSimpanSaja" = dibanding kalau token cuma disimpan (HODL), istilah yang lebih mudah dipahami trader saham.
 */
export function pnlIdr(o: { capitalUsd: number; valueUsd: number; feesUsd: number; hodlUsd: number; usdIdr: number }): PnlIdr {
  const k = o.usdIdr;
  return {
    modalIdr: o.capitalUsd * k,
    nilaiIdr: o.valueUsd * k,
    untungRugiIdr: (o.valueUsd - o.capitalUsd) * k,
    untungRugiPct: ((o.valueUsd - o.capitalUsd) / o.capitalUsd) * 100,
    feeIdr: o.feesUsd * k,
    vsSimpanSajaIdr: (o.valueUsd - o.hodlUsd) * k,
  };
}
