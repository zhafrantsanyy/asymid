import type { Metadata } from 'next';
import { getSession } from '@/lib/data';
import { rank } from '@/lib/tiers';
import { dateParts, dateTime } from '@/lib/format';
import { Icon, PageHead, Upsell } from '@/components/ui';

export const metadata: Metadata = { title: 'Jadwal live' };

const KIND: Record<string, string> = { live: 'Live', deadline: 'Tugas', circle: 'Circle', private: 'Private' };

export default async function JadwalPage() {
  const { supabase, dash } = await getSession();
  if (rank(dash.tier) < 1) {
    return <><PageHead title="Jadwal live" /><Upsell title="Sesi live untuk anggota Circle dan Academy" body="Office hour mingguan untuk Circle. Live review, kickoff tiap level, dan rekaman lengkap untuk Academy." need="Circle" /></>;
  }
  const now = new Date().toISOString();
  const [{ data: upcoming }, { data: past }] = await Promise.all([
    supabase.from('events').select('id, title, kind, starts_at, ends_at, description, join_url').gte('starts_at', now).order('starts_at'),
    supabase.from('events').select('id, title, starts_at, ends_at, recording_url').lt('starts_at', now).order('starts_at', { ascending: false }).limit(10),
  ]);

  return (
    <>
      <PageHead title="Jadwal live" sub="Semua waktu dalam WIB. Rekaman muncul di bawah setelah sesi selesai." />
      <div className="card">
        <h3>Akan datang</h3>
        <div className="list">
          {upcoming?.length ? upcoming.map((e) => {
            const p = dateParts(e.starts_at);
            return (
              <div className="li" key={e.id}>
                <div className="cal"><b>{p.day}</b><span>{p.month}</span></div>
                <div className="grow"><div className="t">{e.title}</div><div className="small mute">{dateTime(e.starts_at)}{e.description ? ` · ${e.description}` : ''}</div></div>
                <span className={`pill ${e.kind === 'live' ? 'ok' : ''}`}>{KIND[e.kind]}</span>
                {e.join_url && <a className="btn sm" href={e.join_url} target="_blank" rel="noreferrer">Gabung</a>}
              </div>
            );
          }) : <p className="empty">Belum ada jadwal baru.</p>}
        </div>
      </div>
      <div className="card">
        <h3>Rekaman</h3>
        <div className="list">
          {past?.length ? past.map((e) => (
            <div className="li" key={e.id}>
              <div className="ico"><Icon name="video" /></div>
              <div className="grow"><div className="t">{e.title}</div><div className="small mute">{dateTime(e.starts_at)}</div></div>
              {e.recording_url ? <a className="btn sm ghost" href={e.recording_url} target="_blank" rel="noreferrer">Tonton</a> : <span className="small mute">Rekaman diproses</span>}
            </div>
          )) : <p className="empty">Belum ada rekaman.</p>}
        </div>
      </div>
    </>
  );
}
