'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { num, relative, shortDate, dateTime } from '@/lib/format';
import type { AgentConfig, AgentPool } from '@/lib/types';
import { Icon } from '@/components/ui';
import { acceptDisclosures, deleteAgent, goLive, killAgent, markRevoked, recordPermission, saveDraft, startSimulation, type Result } from './actions';

/** Wallet Solana di browser (Phantom, Solflare, Backpack memakai bentuk yang sama). */
interface SolanaWallet {
  connect(): Promise<{ publicKey: { toString(): string } }>;
  signMessage(message: Uint8Array, display?: 'utf8'): Promise<{ signature: Uint8Array }>;
}
declare global { interface Window { solana?: SolanaWallet; phantom?: { solana?: SolanaWallet }; solflare?: SolanaWallet } }
const solanaWallet = () => (typeof window === 'undefined' ? undefined : window.phantom?.solana ?? window.solflare ?? window.solana);
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const base58 = (bytes: Uint8Array) => {
  const digits = [0];
  for (const b of bytes) {
    let carry = b;
    for (let i = 0; i < digits.length; i++) { carry += digits[i] << 8; digits[i] = carry % 58; carry = (carry / 58) | 0; }
    while (carry) { digits.push(carry % 58); carry = (carry / 58) | 0; }
  }
  let out = '';
  for (const b of bytes) { if (b !== 0) break; out += '1'; }
  for (let i = digits.length - 1; i >= 0; i--) out += B58[digits[i]];
  return out;
};

const STEPS = ['Wallet', 'Strategi', 'Batas risiko', 'Izin', 'Persetujuan', 'Mulai'];
const PRESETS = [
  { id: 'santai', name: 'Santai', desc: 'Range lebar ±15%, likuiditas rata. Jarang dipindah, cocok untuk yang jarang cek.', width: 15, reb: 1 },
  { id: 'seimbang', name: 'Seimbang', desc: 'Range ±8%, likuiditas menumpuk di tengah. Dipindah saat harga keluar range.', width: 8, reb: 3 },
  { id: 'aktif', name: 'Aktif', desc: 'Range ±4%. Fee lebih tinggi, tapi rugi saat harga lari dan biaya pindah lebih besar.', width: 4, reb: 7 },
] as const;
const ACKS = [
  'Saya paham LP bisa rugi, termasuk impermanent loss, dan hasil masa lalu tidak menjamin hasil ke depan.',
  'Saya paham Agent menjalankan aturan yang saya buat. Ini bukan nasihat keuangan dan bukan janji hasil.',
  'Saya paham risiko smart contract, biaya jaringan, dan gangguan jaringan tetap ada walau Agent berjalan normal.',
  'Saya tahu cara memakai kill switch dan mencabut izin.',
];
const ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const feeLabel = (bps: number) => `${num(bps / 100, 2)}%`;

function firstStep(c: AgentConfig | null) {
  if (!c?.wallet_address) return 0;
  if (!c.pool_id || !c.preset) return 1;
  if (!c.permission_expires_at || new Date(c.permission_expires_at) < new Date()) return 2;
  if (!c.disclosures_version) return 4;
  return 5;
}

function useAction() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  const router = useRouter();
  const run = (fn: () => Promise<Result>, after?: (r: Result) => void) => start(async () => {
    setError(undefined);
    const r = await fn();
    if (r.error) { setError(r.error); return; }
    after?.(r);
    router.refresh();
  });
  return { pending, error, setError, run };
}

export function AgentWizard({ config, pools, maxCapital, tierName }: { config: AgentConfig | null; pools: AgentPool[]; maxCapital: number; tierName: string }) {
  const [step, setStep] = useState(firstStep(config));
  const [wallet, setWallet] = useState(config?.wallet_address ?? '');
  const [poolId, setPoolId] = useState(config?.pool_id ?? '');
  const [preset, setPreset] = useState<string>(config?.preset ?? '');
  const [cap, setCap] = useState(config?.capital_cap_usd ?? Math.min(2000, maxCapital));
  const [width, setWidth] = useState(config?.range_width_pct ?? 10);
  const [trigger, setTrigger] = useState(config?.rebalance_trigger ?? 'out_of_range');
  const [maxReb, setMaxReb] = useState(config?.max_rebalances_per_week ?? 2);
  const [stop, setStop] = useState(config?.auto_stop_loss_pct ?? 8);
  const [slip, setSlip] = useState(config?.slippage_bps ?? 50);
  const [days, setDays] = useState(30);
  const [acks, setAcks] = useState([false, false, false, false]);
  const { pending, error, setError, run } = useAction();
  const id = config?.id ?? null;
  const pool = pools.find((p) => p.id === poolId);

  const connect = async () => {
    setError(undefined);
    const w = solanaWallet();
    if (!w) return setError('Wallet Solana tidak terdeteksi. Pasang Phantom atau Solflare, atau tempel alamat wallet kamu di bawah.');
    try {
      const { publicKey } = await w.connect();
      setWallet(publicKey.toString());
    } catch { setError('Koneksi wallet dibatalkan.'); }
  };

  const signPermission = async () => {
    setError(undefined);
    if (!id || !pool) return;
    const w = solanaWallet();
    if (!w) return setError('Butuh wallet Solana (Phantom/Solflare) untuk menandatangani izin.');
    const message = [
      'ASYM Agent: izin terbatas', `Wallet: ${wallet}`, `Pool: ${pool.pair} ${feeLabel(pool.fee_bps)} (${pool.chain})`,
      `Modal maksimal: $${cap}`, `Berlaku: ${days} hari`,
      `Boleh: buka/tambah/tarik/pindah likuiditas Meteora DLMM di pool ini dari brankas milikku, klaim fee ke brankas, swap rebalance dengan slippage maks ${num(slip / 100, 2)}%.`,
      'Tidak boleh: transfer ke alamat lain, menarik dana dari brankas, memakai pool atau program lain.', `Agent: ${id}`,
    ].join('\n');
    try {
      const { signature } = await w.signMessage(new TextEncoder().encode(message), 'utf8');
      run(() => recordPermission(id, `sig:${base58(signature)}`, days), () => setStep(4));
    } catch { setError('Tanda tangan dibatalkan.'); }
  };

  let body: React.ReactNode;
  let next: React.ReactNode = null;
  if (step === 0) {
    body = (
      <>
        <h3>Hubungkan wallet kamu</h3>
        <p className="mute">Agent bekerja dari wallet milikmu sendiri. ASYM tidak pernah meminta seed phrase atau private key.</p>
        <div className="row"><button type="button" className="btn" onClick={connect}>Hubungkan Phantom / Solflare</button></div>
        <label className="f" htmlFor="ag-wallet">Atau tempel alamat wallet Solana<input id="ag-wallet" type="text" value={wallet} onChange={(e) => setWallet(e.target.value.trim())} placeholder="mis. 7Xf3…" spellCheck={false} /></label>
        {wallet && ADDR.test(wallet) && <div className="note">Wallet: <span className="mono">{short(wallet)}</span></div>}
        <div className="note risk">Siapa pun yang meminta seed phrase kamu, termasuk yang mengaku dari ASYM, adalah penipu.</div>
      </>
    );
    next = <button className="btn pri" disabled={!ADDR.test(wallet) || pending} onClick={() => run(() => saveDraft(id, { wallet_address: wallet }), () => setStep(1))}>Lanjut →</button>;
  } else if (step === 1) {
    body = (
      <>
        <h3>Pilih pool</h3>
        <div className="grid g3">
          {pools.map((p) => (
            <button type="button" key={p.id} className={`opt ${poolId === p.id ? 'on' : ''}`} aria-pressed={poolId === p.id} onClick={() => setPoolId(p.id)}>
              <b>{p.pair}</b><span className="small mute">Fee {feeLabel(p.fee_bps)} · {p.chain} · {p.dex}</span><span className="small mute">Volatilitas {p.volatility}</span>
            </button>
          ))}
        </div>
        <h3>Pilih gaya strategi</h3>
        <div className="grid g3">
          {PRESETS.map((p) => (
            <button type="button" key={p.id} className={`opt ${preset === p.id ? 'on' : ''}`} aria-pressed={preset === p.id}
              onClick={() => { setPreset(p.id); setWidth(p.width); setMaxReb(p.reb); }}>
              <b>{p.name}</b><span className="small mute">{p.desc}</span>
            </button>
          ))}
        </div>
      </>
    );
    next = <button className="btn pri" disabled={!poolId || !preset || pending}
      onClick={() => run(() => saveDraft(id, { pool_id: poolId, preset, range_width_pct: width, max_rebalances_per_week: maxReb }), () => setStep(2))}>Lanjut →</button>;
  } else if (step === 2) {
    body = (
      <>
        <h3>Atur batas risiko</h3>
        <p className="mute">Agent tidak akan melewati batas ini, apa pun kondisinya.</p>
        <div className="grid g2">
          <label className="f" htmlFor="ag-cap">Modal maksimal (USD, batas tier {tierName}: ${num(maxCapital)})<input id="ag-cap" type="number" min={50} max={maxCapital} value={cap} onChange={(e) => setCap(Math.min(maxCapital, Math.max(0, +e.target.value || 0)))} /></label>
          <label className="f" htmlFor="ag-w">Lebar range: <b className="mono">±{width}%</b><input id="ag-w" type="range" min={2} max={40} value={width} onChange={(e) => setWidth(+e.target.value)} /></label>
          <label className="f" htmlFor="ag-trig">Pemicu rebalance
            <select id="ag-trig" value={trigger} onChange={(e) => setTrigger(e.target.value as AgentConfig['rebalance_trigger'])}>
              <option value="out_of_range">Saat harga keluar range</option>
              <option value="near_edge">Saat harga di 10% tepi range</option>
              <option value="notify_only">Jangan rebalance, kirim notifikasi saja</option>
            </select>
          </label>
          <label className="f" htmlFor="ag-reb">Rebalance maksimal per minggu<input id="ag-reb" type="number" min={0} max={7} value={maxReb} onChange={(e) => setMaxReb(Math.min(7, Math.max(0, +e.target.value || 0)))} /></label>
          <label className="f" htmlFor="ag-stop">Berhenti otomatis jika rugi vs HODL lebih dari: <b className="mono">{stop}%</b><input id="ag-stop" type="range" min={2} max={25} value={stop} onChange={(e) => setStop(+e.target.value)} /></label>
          <label className="f" htmlFor="ag-slip">Slippage maksimal saat swap
            <select id="ag-slip" value={slip} onChange={(e) => setSlip(+e.target.value)}><option value={30}>0,3%</option><option value={50}>0,5%</option><option value={100}>1%</option></select>
          </label>
        </div>
        <div className="note">Agent berhenti dan menarik likuiditas ke brankas jika rugi vs HODL melewati {stop}%.</div>
      </>
    );
    next = <button className="btn pri" disabled={cap < 50 || pending}
      onClick={() => run(() => saveDraft(id, { capital_cap_usd: cap, range_width_pct: width, rebalance_trigger: trigger, max_rebalances_per_week: maxReb, auto_stop_loss_pct: stop, slippage_bps: slip }), () => setStep(3))}>Lanjut →</button>;
  } else if (step === 3) {
    body = (
      <>
        <h3>Berikan izin terbatas</h3>
        <p className="mute">Kamu menandatangani izin yang hanya mencakup kolom kiri. Tanda tangan ini tidak memindahkan dana dan bisa dicabut kapan saja.</p>
        <div className="perm">
          <div className="card sunk"><span className="eyebrow lime">Agent boleh</span><ul>
            {['Menambah dan menarik likuiditas di pool terpilih', 'Mengambil fee dan memasukkannya kembali ke posisi', `Swap untuk rebalance, slippage maks ${num(slip / 100, 2)}%`, `Memakai modal sampai $${num(cap)}`].map((x) => <li key={x}><span className="pos"><Icon name="check" size={16} /></span>{x}</li>)}
          </ul></div>
          <div className="card sunk"><span className="eyebrow neg">Agent tidak bisa</span><ul>
            {['Mengirim token ke alamat lain', 'Memberi approval ke kontrak lain', 'Masuk ke pool yang tidak kamu pilih', 'Mengubah pemilik wallet atau izin'].map((x) => <li key={x}><span className="neg">✕</span>{x}</li>)}
          </ul></div>
        </div>
        <label className="f" htmlFor="ag-exp" style={{ maxWidth: 320 }}>Izin berlaku selama
          <select id="ag-exp" value={days} onChange={(e) => setDays(+e.target.value)}><option value={7}>7 hari</option><option value={30}>30 hari</option><option value={90}>90 hari</option></select>
        </label>
      </>
    );
    next = <button className="btn pri" disabled={pending} onClick={signPermission}>Tanda tangani di wallet →</button>;
  } else if (step === 4) {
    body = (
      <>
        <h3>Baca dan setujui</h3>
        <div className="card sunk tbl">
          <table><tbody>
            <tr><td className="mute">Wallet</td><td className="mono">{wallet ? short(wallet) : '-'}</td></tr>
            <tr><td className="mute">Pool</td><td>{pool ? `${pool.pair} · fee ${feeLabel(pool.fee_bps)} · ${pool.chain}` : '-'}</td></tr>
            <tr><td className="mute">Strategi</td><td>{PRESETS.find((p) => p.id === preset)?.name ?? '-'} · range ±{width}%</td></tr>
            <tr><td className="mute">Modal maks</td><td className="mono">${num(cap)}</td></tr>
            <tr><td className="mute">Berhenti otomatis</td><td className="mono">rugi vs HODL &gt; {stop}%</td></tr>
            <tr><td className="mute">Izin</td><td>{config?.permission_expires_at ? `berlaku sampai ${shortDate(config.permission_expires_at)}` : '-'}, bisa dicabut</td></tr>
            <tr><td className="mute">Biaya</td><td>Langganan tetap. Tanpa fee dari hasil.</td></tr>
          </tbody></table>
        </div>
        <div>{ACKS.map((t, i) => (
          <label className="chk" key={i} htmlFor={`ack${i}`}><input type="checkbox" id={`ack${i}`} checked={acks[i]} onChange={(e) => setAcks((a) => a.map((v, j) => (j === i ? e.target.checked : v)))} /><span>{t}</span></label>
        ))}</div>
      </>
    );
    next = <button className="btn pri" disabled={!acks.every(Boolean) || pending || !id} onClick={() => run(() => acceptDisclosures(id!), () => setStep(5))}>Setuju →</button>;
  } else {
    body = (
      <>
        <h3>Mulai dengan simulasi</h3>
        <p className="mute">Agent berjalan 7 hari dengan uang bohongan dan data pasar nyata. Kamu melihat semua keputusannya sebelum memakai dana sungguhan.</p>
        <div className="grid g2">
          <div className="opt on"><b>Mode simulasi · 7 hari</b><span className="small mute">Wajib untuk setiap Agent baru. Tidak ada transaksi on-chain.</span></div>
          <div className="opt" aria-disabled="true" style={{ opacity: .45 }}><b>Langsung live</b><span className="small mute">Terbuka setelah simulasi 7 hari selesai.</span></div>
        </div>
      </>
    );
    next = <button className="btn pri" disabled={pending || !id} onClick={() => run(() => startSimulation(id!))}>Mulai simulasi</button>;
  }

  return (
    <div className="card" style={{ gap: 16 }}>
      <div className="steps">{STEPS.map((s, i) => <span key={s} className={i < step ? 'done' : i === step ? 'now' : ''}>{i + 1}. {s}</span>)}</div>
      {body}
      {error && <p className="err" role="alert">{error}</p>}
      <div className="between">
        <button className="btn ghost" disabled={step === 0 || pending} onClick={() => setStep((s) => Math.max(0, s - 1))}>← Kembali</button>
        {pending ? <button className="btn pri" disabled>Menyimpan...</button> : next}
      </div>
    </div>
  );
}

interface Snapshot { position_value_usd: number | null; fees_usd: number | null; il_usd: number | null; net_vs_hodl_pct: number | null; price: number | null; range_lower: number | null; range_upper: number | null; in_range: boolean | null; is_simulated: boolean; captured_at: string }

export function AgentConsole({ config: c, pool, events, snapshot: s, canCreateNew }: {
  config: AgentConfig; pool?: AgentPool; events: { id: number; kind: string; message: string; created_at: string }[]; snapshot: Snapshot | null; canCreateNew: boolean;
}) {
  const [armed, setArmed] = useState(false);
  const { pending, error, run } = useAction();
  const stopped = c.status === 'stopped';
  const simEnds = c.simulation_started_at ? new Date(new Date(c.simulation_started_at).getTime() + 7 * 86400e3) : null;
  const simDay = c.simulation_started_at ? Math.min(7, Math.floor((Date.now() - new Date(c.simulation_started_at).getTime()) / 86400e3) + 1) : 0;
  const canGoLive = c.status === 'simulating' && simEnds !== null && simEnds <= new Date();
  const statusPill = c.status === 'live' ? ['ok', 'Live'] : c.status === 'simulating' ? ['warn', `Mode simulasi · hari ${simDay} dari 7`] : ['risk', 'Dihentikan'];

  return (
    <>
      <div className="killbar">
        <div className="row">
          <span className={`pill ${statusPill[0]}`}><span className="dot" />{statusPill[1]}</span>
          <span className="small mute">{pool ? `${pool.pair} · fee ${feeLabel(pool.fee_bps)} · ${pool.chain}` : ''}{c.wallet_address ? ` · ${short(c.wallet_address)}` : ''}</span>
        </div>
        {stopped ? (
          <div className="row">
            {c.permission_revoked_at ? <span className="pill">Izin dicabut</span> : <button className="btn danger" disabled={pending} onClick={() => run(() => markRevoked(c.id, null))}>Tandai izin sudah dicabut</button>}
            {canCreateNew && <button className="btn" disabled={pending} onClick={() => run(() => deleteAgent(c.id))}>Setup Agent baru</button>}
          </div>
        ) : (
          <div className="row">
            {c.status === 'simulating' && <button className="btn sm" disabled={!canGoLive || pending} onClick={() => run(() => goLive(c.id))} title={canGoLive ? undefined : `Bisa live setelah ${simEnds ? dateTime(simEnds.toISOString()) : ''}`}>Jadikan live</button>}
            <button className="btn kill" disabled={pending} onClick={() => {
              if (!armed) { setArmed(true); setTimeout(() => setArmed(false), 5000); return; }
              setArmed(false); run(() => killAgent(c.id));
            }}>{armed ? 'Tekan lagi untuk konfirmasi' : 'Kill switch: hentikan & tarik dana'}</button>
          </div>
        )}
      </div>
      {error && <p className="err" role="alert">{error}</p>}
      {c.status === 'simulating' && simEnds && !canGoLive && <div className="note">Simulasi selesai {dateTime(simEnds.toISOString())}. Setelah itu tombol &quot;Jadikan live&quot; aktif.</div>}
      {stopped && <div className="note risk">Agent berhenti{c.stopped_at ? ` ${relative(c.stopped_at)}` : ''}. Likuiditas ditarik ke brankas kamu. {c.permission_revoked_at ? 'Izin sudah dicabut.' : 'Cabut juga izin keeper di brankas agar Agent tidak bisa bertransaksi lagi.'}</div>}

      {s ? (
        <div className="grid g4">
          <div className="card"><span className="eyebrow">Nilai posisi</span><div className="stat">${num(s.position_value_usd ?? 0)}</div><span className="small mute">modal maks ${num(c.capital_cap_usd ?? 0)}</span></div>
          <div className="card"><span className="eyebrow">Fee terkumpul</span><div className="stat pos">+${num(s.fees_usd ?? 0, 2)}</div></div>
          <div className="card"><span className="eyebrow">Impermanent loss</span><div className="stat neg">−${num(Math.abs(s.il_usd ?? 0), 2)}</div><span className="small mute">vs HODL</span></div>
          <div className="card"><span className="eyebrow">Net vs HODL</span><div className={`stat ${(s.net_vs_hodl_pct ?? 0) >= 0 ? 'pos' : 'neg'}`}>{(s.net_vs_hodl_pct ?? 0) >= 0 ? '+' : ''}{num(s.net_vs_hodl_pct ?? 0, 2)}%</div><span className="small mute">{s.is_simulated ? 'simulasi' : 'setelah biaya'} · {relative(s.captured_at)}</span></div>
        </div>
      ) : (
        <p className="empty">Belum ada data posisi. Angka muncul setelah Agent engine mengirim laporan pertamanya.</p>
      )}

      <div className="grid g2">
        <div className="card">
          <h3>Aturan</h3>
          <div className="tbl"><table><tbody>
            <tr><td className="mute">Range</td><td className="mono">±{c.range_width_pct}%{s?.range_lower && s.range_upper ? ` (${num(s.range_lower)}–${num(s.range_upper)})` : ''}</td></tr>
            <tr><td className="mute">Rebalance</td><td>{c.rebalance_trigger === 'out_of_range' ? 'Saat keluar range' : c.rebalance_trigger === 'near_edge' ? 'Saat dekat tepi range' : 'Notifikasi saja'} · maks {c.max_rebalances_per_week}/minggu</td></tr>
            <tr><td className="mute">Berhenti otomatis</td><td className="mono">rugi vs HODL &gt; {c.auto_stop_loss_pct}%</td></tr>
            <tr><td className="mute">Slippage maks</td><td className="mono">{num(c.slippage_bps / 100, 2)}%</td></tr>
            <tr><td className="mute">Izin berakhir</td><td>{c.permission_expires_at ? shortDate(c.permission_expires_at) : '-'}</td></tr>
          </tbody></table></div>
        </div>
        <div className="card">
          <h3>Log aktivitas</h3>
          <div className="list">
            {events.length ? events.map((e) => (
              <div className="li" key={e.id}>
                <span className="dot" style={{ color: e.kind === 'kill_switch' ? 'var(--risk)' : e.kind.endsWith('started') ? 'var(--lime)' : 'var(--slate)' }} />
                <div className="grow"><div className="t" style={{ fontWeight: 400 }}>{e.message}</div><div className="small mute">{relative(e.created_at)}</div></div>
              </div>
            )) : <p className="empty">Belum ada aktivitas.</p>}
          </div>
        </div>
      </div>
    </>
  );
}
