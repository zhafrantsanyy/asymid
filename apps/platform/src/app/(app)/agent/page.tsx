import Link from 'next/link';
import type { Metadata } from 'next';
import { getSession } from '@/lib/data';
import { AGENT_LIMITS, TIERS, rank } from '@/lib/tiers';
import { Icon, PageHead, Progress, Upsell } from '@/components/ui';
import type { AgentConfig, AgentPool } from '@/lib/types';
import { AgentConsole, AgentWizard } from './AgentClient';

export const metadata: Metadata = { title: 'Agent' };

const DISCLAIMER = 'ASYM Agent adalah alat otomasi yang menjalankan aturan buatan pengguna di wallet pengguna sendiri. Bukan nasihat keuangan, bukan pengelolaan dana, dan tidak menjanjikan hasil. Semua aset kripto berisiko tinggi. Tanpa fee dari hasil.';

export default async function AgentPage() {
  const { supabase, dash } = await getSession();
  const limits = AGENT_LIMITS[dash.tier];
  const head = (title: string) => <PageHead eyebrow="ASYM Agent" title={title} sub="Bot LP otomatis. Dana tetap di brankas milikmu sendiri." />;

  if (rank(dash.tier) < 2) {
    return (
      <>
        {head('Agent')}
        <div className="grid g3">
          <div className="card"><span className="lime"><Icon name="shield" size={22} /></span><h3>Non-custodial</h3><p className="small mute">ASYM tidak pernah memegang dana. Agent hanya punya izin terbatas yang bisa kamu cabut.</p></div>
          <div className="card"><span className="lime"><Icon name="agent" size={22} /></span><h3>Monitor & rebalance</h3><p className="small mute">Pantau posisi 24 jam, rebalance sesuai aturanmu, klaim fee, kirim laporan.</p></div>
          <div className="card"><span className="lime"><Icon name="lock" size={22} /></span><h3>Kill switch</h3><p className="small mute">Satu tombol untuk menghentikan Agent dan menarik semua likuiditas ke brankas milikmu.</p></div>
        </div>
        <Upsell title="Agent khusus Academy & Private" body="Agent terbuka setelah kamu lulus Ujian L3 (concentrated liquidity). Kami tidak memberi otomasi kepada orang yang belum paham risikonya." need="Academy" />
      </>
    );
  }

  const { data: configs } = await supabase.from('agent_configs').select('*').order('updated_at', { ascending: false });
  const list = (configs ?? []) as AgentConfig[];
  const current = list.find((c) => c.status !== 'stopped') ?? list[0] ?? null;

  if (!dash.agent.eligible && !current) {
    const { data: gate } = await supabase.from('lessons').select('id').eq('is_agent_gate', true).single();
    const g = dash.agent.gate_progress;
    return (
      <>
        {head('Setup Agent')}
        <div className="card">
          <span className="eyebrow">Syarat</span>
          <h3>Selesaikan L0 sampai L3 dan lulus ujiannya</h3>
          <div className="list">
            <div className="li"><div className="ico done"><Icon name="check" /></div><div className="grow"><div className="t">Tier {TIERS[dash.tier].name}</div><div className="small mute">{limits.name}: {limits.positions} posisi, modal maksimal ${limits.capital.toLocaleString('id-ID')}</div></div></div>
            <div className="li"><div className={`ico ${g.done >= g.total ? 'done' : ''}`}><Icon name={g.done >= g.total ? 'check' : 'book'} /></div><div className="grow"><div className="t">Pelajaran L0 sampai L3</div><div className="small mute">{g.done}/{g.total} selesai</div><div style={{ marginTop: 6 }}><Progress value={g.done} total={g.total} /></div></div><Link className="btn sm" href="/academy">Lanjutkan</Link></div>
            <div className="li"><div className="ico"><Icon name="quiz" /></div><div className="grow"><div className="t">Ujian L3, nilai minimal 80</div><div className="small mute">Maksimal 3 percobaan per 24 jam</div></div>{gate && <Link className="btn sm" href={`/academy/${gate.id}`}>Buka ujian</Link>}</div>
          </div>
        </div>
      </>
    );
  }

  const { data: pools } = await supabase.from('agent_pools').select('id, pair, fee_bps, chain, dex, volatility').eq('is_active', true).order('position');

  if (!current || current.status === 'draft') {
    return (
      <>
        {head('Setup Agent')}
        <AgentWizard config={current} pools={(pools ?? []) as AgentPool[]} maxCapital={limits.capital} tierName={TIERS[dash.tier].name} />
        <p className="disc">{DISCLAIMER}</p>
      </>
    );
  }

  const [{ data: events }, { data: snaps }] = await Promise.all([
    supabase.from('agent_events').select('id, kind, message, created_at').eq('agent_id', current.id).order('created_at', { ascending: false }).limit(20),
    supabase.from('agent_snapshots').select('*').eq('agent_id', current.id).order('captured_at', { ascending: false }).limit(1),
  ]);
  const pool = (pools ?? []).find((p) => p.id === current.pool_id) as AgentPool | undefined;

  return (
    <>
      {head('Konsol Agent')}
      <AgentConsole config={current} pool={pool} events={events ?? []} snapshot={snaps?.[0] ?? null} canCreateNew={dash.agent.eligible} />
      <p className="disc">{DISCLAIMER}</p>
    </>
  );
}
