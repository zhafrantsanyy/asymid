import Link from 'next/link';
import type { Metadata } from 'next';
import { getSession } from '@/lib/data';
import { AGENT_LIMITS, TIERS, rank } from '@/lib/tiers';
import { relative, shortDate } from '@/lib/format';
import { PageHead } from '@/components/ui';
import type { Tier } from '@/lib/types';
import { AdminMembershipForm, MarkReadButton, ProfileForm } from './Forms';

export const metadata: Metadata = { title: 'Akun & paket' };

export default async function AkunPage() {
  const { supabase, user, dash } = await getSession();
  const [{ data: settings }, { data: notes }, cohorts] = await Promise.all([
    supabase.from('user_settings').select('timezone, notify_live, notify_feedback, notify_agent_report, notify_agent_alert').eq('user_id', user.id).single(),
    supabase.from('notifications').select('id, title, body, link, read_at, created_at').order('created_at', { ascending: false }).limit(20),
    dash.role === 'admin' ? supabase.from('cohorts').select('id, name').order('starts_on', { ascending: false }).then((r) => r.data ?? []) : Promise.resolve([]),
  ]);
  const tiers = Object.keys(TIERS) as Tier[];

  return (
    <>
      <PageHead title="Akun & paket" sub={<>Paket kamu sekarang: <b>{TIERS[dash.tier].name}</b>{dash.period_end ? ` · berlaku sampai ${shortDate(dash.period_end)}` : ''}</>} />

      <section id="notifikasi" className="card">
        <div className="between"><h3>Notifikasi</h3>{notes?.some((n) => !n.read_at) && <MarkReadButton />}</div>
        <div className="list">
          {notes?.length ? notes.map((n) => (
            <div className="li" key={n.id}>
              <span className="dot" style={{ color: n.read_at ? 'var(--line)' : 'var(--lime)' }} />
              <div className="grow"><div className="t">{n.title}</div>{n.body && <div className="small mute">{n.body}</div>}<div className="small mute">{relative(n.created_at)}</div></div>
              {n.link && <Link className="btn sm ghost" href={n.link}>Buka</Link>}
            </div>
          )) : <p className="empty">Belum ada notifikasi.</p>}
        </div>
      </section>

      <section id="paket" className="grid g4">
        {tiers.map((t) => (
          <div key={t} className={`tier ${dash.tier === t ? 'cur' : ''}`}>
            <div className="between"><h3>{TIERS[t].name}</h3>{dash.tier === t && <span className="pill ok">Aktif</span>}</div>
            <div className="stat md">{TIERS[t].price}</div>
            <ul>{TIERS[t].perks.map((p) => <li key={p}>{p}</li>)}</ul>
            <div className="small"><span className="mute">Agent:</span> {TIERS[t].agent}</div>
            {rank(t) > rank(dash.tier) && (process.env.NEXT_PUBLIC_UPGRADE_URL
              ? <a className="btn sm pri" href={`${process.env.NEXT_PUBLIC_UPGRADE_URL}${process.env.NEXT_PUBLIC_UPGRADE_URL.includes('?') ? '&' : '?'}paket=${t}`} target="_blank" rel="noreferrer">Upgrade</a>
              : <span className="small mute">Hubungi tim ASYM untuk upgrade.</span>)}
          </div>
        ))}
      </section>

      <div className="card">
        <h3>Akses ASYM Agent</h3>
        <div className="tbl"><table>
          <thead><tr><th /><th>{AGENT_LIMITS.academy.name}</th><th>{AGENT_LIMITS.private.name}</th></tr></thead>
          <tbody>
            <tr><td className="mute">Siapa</td><td>Academy, setelah lulus Ujian L3</td><td>Private, setelah lulus Ujian L3</td></tr>
            <tr><td className="mute">Posisi aktif</td><td className="mono">{AGENT_LIMITS.academy.positions}</td><td className="mono">{AGENT_LIMITS.private.positions}</td></tr>
            <tr><td className="mute">Modal maks</td><td className="mono">${AGENT_LIMITS.academy.capital.toLocaleString('id-ID')}</td><td className="mono">${AGENT_LIMITS.private.capital.toLocaleString('id-ID')}</td></tr>
            <tr><td className="mute">Biaya</td><td>Gratis selama batch, lalu Rp 299rb/bln</td><td>Gratis 12 bulan, lalu Rp 499rb/bln</td></tr>
            <tr><td className="mute">Fee dari hasil</td><td>Tidak ada</td><td>Tidak ada</td></tr>
          </tbody>
        </table></div>
      </div>

      <ProfileForm fullName={dash.full_name ?? ''} email={user.email ?? ''} settings={settings ?? { timezone: 'Asia/Jakarta', notify_live: true, notify_feedback: true, notify_agent_report: true, notify_agent_alert: true }} />

      {dash.role === 'admin' && <AdminMembershipForm cohorts={cohorts} />}
    </>
  );
}
