'use client';
import { useState } from 'react';
import Link from 'next/link';
import { num } from '@/lib/format';

/** Impermanent loss for a 50/50 full-range pool when one asset moves by pct %. */
export function impermanentLoss(pct: number) {
  const r = 1 + pct / 100;
  return (2 * Math.sqrt(r)) / (1 + r) - 1;
}

/** Capital efficiency of a symmetric concentrated range ±w vs full range (Uniswap v3). */
export function capitalEfficiency(w: number) {
  const pa = 1 - w, pb = 1 + w;
  return 1 / (1 - Math.pow(pa / pb, 0.25));
}

export function ILCalculator() {
  const [move, setMove] = useState(-30);
  const [cap, setCap] = useState(1000);
  const il = impermanentLoss(move);
  const hodl = (cap / 2) * (1 + move / 100) + cap / 2;
  const lp = hodl * (1 + il);
  return (
    <div className="grid g2">
      <div className="card">
        <h3>Input</h3>
        <label className="f" htmlFor="il-move">Perubahan harga aset volatil: <b className="mono">{move > 0 ? '+' : ''}{move}%</b>
          <input id="il-move" type="range" min={-90} max={300} step={5} value={move} onChange={(e) => setMove(+e.target.value)} />
        </label>
        <label className="f" htmlFor="il-cap">Modal awal (USD)
          <input id="il-cap" type="number" min={10} value={cap} onChange={(e) => setCap(Math.max(0, +e.target.value || 0))} />
        </label>
        <p className="small mute">Model: pool 50/50 full range (x·y=k), belum termasuk fee.</p>
      </div>
      <div className="card">
        <h3>Hasil</h3>
        <div className="grid g2">
          <div><span className="eyebrow">Impermanent loss</span><div className="stat neg">{num(il * 100, 2)}%</div></div>
          <div><span className="eyebrow">Selisih vs HODL</span><div className="stat neg">−${num(hodl - lp, 2)}</div></div>
          <div><span className="eyebrow">Nilai HODL</span><div className="stat md">${num(hodl, 2)}</div></div>
          <div><span className="eyebrow">Nilai LP</span><div className="stat md">${num(lp, 2)}</div></div>
        </div>
        <div className="note">Fee yang terkumpul harus lebih besar dari angka ini agar LP lebih untung daripada sekadar menyimpan aset.</div>
      </div>
    </div>
  );
}

export function RangeSimulator() {
  const [price, setPrice] = useState(3200);
  const [w, setW] = useState(10);
  const lo = price * (1 - w / 100), hi = price * (1 + w / 100);
  return (
    <div className="grid g2">
      <div className="card">
        <h3>Input</h3>
        <label className="f" htmlFor="rs-price">Harga saat ini (USDC)<input id="rs-price" type="number" min={0} value={price} onChange={(e) => setPrice(Math.max(0, +e.target.value || 0))} /></label>
        <label className="f" htmlFor="rs-w">Lebar range: <b className="mono">±{w}%</b><input id="rs-w" type="range" min={1} max={50} value={w} onChange={(e) => setW(+e.target.value)} /></label>
      </div>
      <div className="card">
        <h3>Hasil</h3>
        <div className="grid g2">
          <div><span className="eyebrow">Batas bawah</span><div className="stat md mono">{num(lo)}</div></div>
          <div><span className="eyebrow">Batas atas</span><div className="stat md mono">{num(hi)}</div></div>
          <div><span className="eyebrow">Efisiensi modal</span><div className="stat lime">{num(capitalEfficiency(w / 100), 1)}×</div></div>
          <div><span className="eyebrow">Keluar range jika</span><div className="stat md">±{w}%</div></div>
        </div>
        <div className="note risk">Range sempit memberi fee lebih besar per dolar, tapi lebih sering keluar range dan IL-nya lebih tajam.</div>
      </div>
    </div>
  );
}

export function RangeCopilot({ canUseAgent }: { canUseAgent: boolean }) {
  const [price, setPrice] = useState(3200);
  const [vol, setVol] = useState(3.1);
  const [days, setDays] = useState(5);
  // ~2 standard deviations of daily moves over the holding window
  const w = Math.min(50, 2 * vol * Math.sqrt(days));
  return (
    <div className="card">
      <span className="eyebrow">Range copilot</span>
      <div className="grid g3">
        <label className="f" htmlFor="cp-price">Harga saat ini<input id="cp-price" type="number" value={price} onChange={(e) => setPrice(+e.target.value || 0)} /></label>
        <label className="f" htmlFor="cp-vol">Volatilitas harian (%)<input id="cp-vol" type="number" step={0.1} value={vol} onChange={(e) => setVol(Math.max(0, +e.target.value || 0))} /></label>
        <label className="f" htmlFor="cp-days">Target hari in range<input id="cp-days" type="number" min={1} max={60} value={days} onChange={(e) => setDays(Math.max(1, +e.target.value || 1))} /></label>
      </div>
      <div className="grid g3">
        <div><span className="eyebrow">Saran lebar</span><div className="stat md">±{num(w, 1)}%</div></div>
        <div><span className="eyebrow">Saran range</span><div className="stat md mono">{num(price * (1 - w / 100))}–{num(price * (1 + w / 100))}</div></div>
        <div><span className="eyebrow">Efisiensi modal</span><div className="stat md lime">{num(capitalEfficiency(w / 100), 1)}×</div></div>
      </div>
      <div className="note">Range ini menutupi sekitar 2 standar deviasi pergerakan harga selama {days} hari. Ini simulasi dari angka yang kamu masukkan, bukan prediksi atau janji hasil.</div>
      {canUseAgent && <Link className="btn ghost" style={{ alignSelf: 'flex-start' }} href="/agent">Pakai di Agent</Link>}
    </div>
  );
}
