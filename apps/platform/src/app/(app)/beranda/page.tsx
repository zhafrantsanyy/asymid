import Link from 'next/link';
import type { Metadata } from 'next';
import { getSession } from '@/lib/data';
import { rank } from '@/lib/tiers';
import { dateParts, dateTime, KIND_LABEL } from '@/lib/format';
import { Icon, PageHead, Progress, Upsell } from '@/components/ui';

export const metadata: Metadata = { title: 'Beranda' };

export default async function Beranda() {
  const { supabase, dash } = await getSession();
  const first = (dash.full_name ?? '').split(' ')[0] || 'kamu';
  const r = rank(dash.tier);

  if (r < 2) {
    const { data: preview } = await supabase.from('lessons').select('id, title, duration_min').eq('is_free_preview', true).order('position');
    return (
      <>
        <PageHead title={`Halo, ${first}`} sub="Mulai dari materi gratis. Satu langkah kecil dulu." />
        <div className="grid g-hero">
          <div className="card">
            <span className="eyebrow">Preview gratis</span>
            <h3>L0 · Fondasi investasi</h3>
            <div className="list">
              {preview?.map((l) => (
                <div className="li" key={l.id}>
                  <div className="ico"><Icon name="video" /></div>
                  <div className="grow"><div className="t">{l.title}</div><div className="small mute">{l.duration_min} menit</div></div>
                  <Link className="btn sm" href={`/academy/${l.id}`}>Tonton</Link>
                </div>
              ))}
            </div>
          </div>
          <div className="card">
            <span className="eyebrow">Tools gratis</span>
            <h3>Kalkulator impermanent loss</h3>
            <p className="mute">Cek berapa IL kalau harga bergerak, sebelum kamu masuk pool.</p>
            <Link className="btn" href="/lab">Buka Lab</Link>
          </div>
        </div>
        <Upsell title="LP Mastery terbuka di tier Academy" body="12 minggu, 5 level, live review mingguan, tugas praktik, sertifikat, dan akses ASYM Agent setelah lulus L3." need="Academy" />
      </>
    );
  }

  const [{ data: events }, { data: assignments }, { data: subs }] = await Promise.all([
    supabase.from('events').select('id, title, kind, starts_at').gte('starts_at', new Date().toISOString()).order('starts_at').limit(3),
    supabase.from('assignments').select('id, title, due_at').order('due_at').limit(10),
    supabase.from('submissions').select('assignment_id, status, score'),
  ]);
  const subBy = new Map((subs ?? []).map((s) => [s.assignment_id, s]));
  const openTasks = (assignments ?? []).filter((a) => !subBy.has(a.id) || subBy.get(a.id)!.status === 'returned').slice(0, 3);
  const { done, total } = dash.progress;
  const next = dash.next_lesson;
  const ag = dash.agent;

  return (
    <>
      <PageHead title={`Halo, ${first}`} sub={dash.cohort ? `${dash.cohort.name} · minggu ${dash.cohort.week} dari ${dash.cohort.weeks_total}` : undefined}
        right={dash.streak_days > 0 ? <span className="pill ok"><span className="dot" />Streak {dash.streak_days} hari</span> : undefined} />
      <div className="grid g-hero">
        <div className="card">
          <span className="eyebrow">Lanjutkan belajar</span>
          {next ? (
            <>
              <h3 style={{ fontSize: 22 }}>{next.title}</h3>
              <p className="mute">{next.level_code} · {next.level_title} · {KIND_LABEL[next.kind]} · {next.duration_min} menit</p>
              <div className="row">
                <Link className="btn pri" href={`/academy/${next.id}`}><Icon name="play" size={14} />Lanjutkan</Link>
                <Link className="btn ghost" href="/academy">Lihat kurikulum</Link>
              </div>
            </>
          ) : (
            <><h3>Semua pelajaran selesai</h3><Link className="btn pri" href="/sertifikat">Lihat sertifikat</Link></>
          )}
          <div className="between small" style={{ marginTop: 6 }}><span className="mute">Progres LP Mastery</span><span className="mono">{done}/{total}</span></div>
          <Progress value={done} total={total} />
        </div>
        <div className="card">
          <span className="eyebrow">ASYM Agent</span>
          {ag.eligible ? (
            ag.status && ag.status !== 'draft' ? (
              <>
                <span className={`pill ${ag.status === 'live' ? 'ok' : ag.status === 'simulating' ? 'warn' : 'risk'}`} style={{ alignSelf: 'flex-start' }}>
                  <span className="dot" />{ag.status === 'live' ? 'Live' : ag.status === 'simulating' ? 'Mode simulasi' : 'Dihentikan'}
                </span>
                <Link className="btn" href="/agent">Buka konsol</Link>
              </>
            ) : (
              <><p className="mute">Kamu sudah memenuhi syarat. Setup butuh sekitar 10 menit.</p><Link className="btn pri" href="/agent">Setup Agent</Link></>
            )
          ) : (
            <>
              <p className="mute">Terbuka setelah kamu lulus Ujian L3.</p>
              <Progress value={ag.gate_progress.done} total={ag.gate_progress.total} />
              <span className="small mute">{ag.gate_progress.done}/{ag.gate_progress.total} pelajaran menuju Ujian L3</span>
            </>
          )}
        </div>
      </div>
      <div className="grid g4">
        <div className="card"><span className="eyebrow">Progres</span><div className="stat">{total ? Math.round((done / total) * 100) : 0}%</div><span className="small mute">{done} dari {total} pelajaran</span></div>
        <div className="card"><span className="eyebrow">Nilai kuis</span><div className="stat">{dash.avg_quiz_score ?? '-'}</div><span className="small mute">rata-rata nilai terbaik</span></div>
        <div className="card"><span className="eyebrow">Tugas terbuka</span><div className="stat">{dash.open_assignments}</div><span className="small mute">belum dikumpulkan</span></div>
        <div className="card"><span className="eyebrow">Live berikutnya</span>
          {dash.next_event ? <><div className="stat md">{dateParts(dash.next_event.starts_at).weekday} {dateParts(dash.next_event.starts_at).time}</div><span className="small mute">{dash.next_event.title}</span></> : <div className="stat md">-</div>}
        </div>
      </div>
      <div className="grid g2">
        <div className="card">
          <div className="between"><h3>Jadwal berikutnya</h3><Link className="small mute" href="/jadwal">Semua</Link></div>
          <div className="list">
            {events?.length ? events.map((e) => (
              <div className="li" key={e.id}>
                <div className="cal"><b>{dateParts(e.starts_at).day}</b><span>{dateParts(e.starts_at).month}</span></div>
                <div className="grow"><div className="t">{e.title}</div><div className="small mute">{dateTime(e.starts_at)}</div></div>
              </div>
            )) : <p className="empty">Belum ada jadwal.</p>}
          </div>
        </div>
        <div className="card">
          <div className="between"><h3>Tugas terbuka</h3><Link className="small mute" href="/tugas">Semua</Link></div>
          <div className="list">
            {openTasks.length ? openTasks.map((a) => (
              <div className="li" key={a.id}>
                <div className="ico"><Icon name="task" /></div>
                <div className="grow"><div className="t">{a.title}</div><div className="small mute">{a.due_at ? `Batas ${dateTime(a.due_at)}` : 'Tanpa batas waktu'}</div></div>
              </div>
            )) : <p className="empty">Tidak ada tugas terbuka.</p>}
          </div>
        </div>
      </div>
    </>
  );
}
