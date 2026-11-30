import type { Metadata } from 'next';
import { getSession } from '@/lib/data';
import { rank } from '@/lib/tiers';
import { dateTime, relative } from '@/lib/format';
import { Icon, PageHead, Upsell } from '@/components/ui';
import { GradeForm, SubmitForm } from './Forms';

export const metadata: Metadata = { title: 'Tugas & kuis' };

export default async function TugasPage() {
  const { supabase, user, dash } = await getSession();
  if (rank(dash.tier) < 2) {
    return <><PageHead title="Tugas & kuis" /><Upsell title="Tugas praktik dinilai mentor" body="Setiap level punya praktik on-chain dan kuis. Nilai dan feedback tersimpan di sini." need="Academy" /></>;
  }
  const isStaff = dash.role === 'mentor' || dash.role === 'admin';
  const [{ data: assignments }, { data: mine }, { data: attempts }, { data: quizzes }] = await Promise.all([
    supabase.from('assignments').select('id, title, description, due_at').order('due_at'),
    supabase.from('submissions').select('id, assignment_id, content, link_url, status, score, feedback, submitted_at').eq('user_id', user.id),
    supabase.from('quiz_attempts').select('quiz_id, score, passed, created_at').eq('user_id', user.id).order('created_at', { ascending: false }),
    supabase.from('quizzes').select('id, pass_score, lesson:lessons(title)'),
  ]);
  const subBy = new Map((mine ?? []).map((s) => [s.assignment_id, s]));
  const graded = (mine ?? []).filter((s) => s.status === 'graded');
  const avg = graded.length ? Math.round(graded.reduce((a, s) => a + (s.score ?? 0), 0) / graded.length) : null;
  const bestByQuiz = new Map<string, number>();
  (attempts ?? []).forEach((a) => bestByQuiz.set(a.quiz_id, Math.max(bestByQuiz.get(a.quiz_id) ?? 0, a.score)));

  const queue = isStaff
    ? (await supabase.from('submissions').select('id, content, link_url, submitted_at, assignment:assignments(title), author:profiles!inner(full_name)').eq('status', 'submitted').neq('user_id', user.id).order('submitted_at')).data
    : null;

  return (
    <>
      <PageHead title="Tugas & kuis" sub="Praktik dinilai mentor dalam 3 hari kerja." />
      <div className="grid g3">
        <div className="card"><span className="eyebrow">Belum dikumpulkan</span><div className="stat">{(assignments ?? []).filter((a) => !subBy.has(a.id)).length}</div></div>
        <div className="card"><span className="eyebrow">Dinilai</span><div className="stat">{graded.length}</div></div>
        <div className="card"><span className="eyebrow">Rata-rata tugas</span><div className="stat lime">{avg ?? '-'}</div></div>
      </div>

      {isStaff && (
        <div className="card">
          <h3>Antrian penilaian ({queue?.length ?? 0})</h3>
          <div className="list">
            {queue?.length ? queue.map((s) => {
              const a = Array.isArray(s.assignment) ? s.assignment[0] : s.assignment;
              const au = Array.isArray(s.author) ? s.author[0] : s.author;
              return (
                <div className="li" key={s.id} style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                  <div className="between"><div className="t">{a?.title}</div><span className="small mute">{au?.full_name} · {relative(s.submitted_at)}</span></div>
                  <p className="small" style={{ whiteSpace: 'pre-wrap' }}>{s.content}</p>
                  {s.link_url && <a className="small" href={s.link_url} target="_blank" rel="noreferrer">{s.link_url}</a>}
                  <GradeForm submissionId={s.id} />
                </div>
              );
            }) : <p className="empty">Tidak ada tugas yang menunggu nilai.</p>}
          </div>
        </div>
      )}

      <div className="card">
        <h3>Tugas praktik</h3>
        <div className="list">
          {(assignments ?? []).map((a) => {
            const s = subBy.get(a.id);
            return (
              <div className="li" key={a.id} style={{ flexWrap: 'wrap' }}>
                <div className={`ico ${s?.status === 'graded' ? 'done' : ''}`}><Icon name={s?.status === 'graded' ? 'check' : 'task'} /></div>
                <div className="grow">
                  <div className="t">{a.title}</div>
                  <div className="small mute">{a.due_at ? `Batas ${dateTime(a.due_at)}` : 'Tanpa batas waktu'}</div>
                  {s?.feedback && <div className="note" style={{ marginTop: 8 }}>Feedback mentor: {s.feedback}</div>}
                </div>
                {s?.status === 'graded' ? <span className="mono">{s.score}</span>
                  : s?.status === 'submitted' ? <><span className="pill warn">Menunggu nilai</span><SubmitForm assignmentId={a.id} initial={s} label="Ubah" /></>
                  : s?.status === 'returned' ? <><span className="pill risk">Perlu revisi</span><SubmitForm assignmentId={a.id} initial={s} label="Kirim revisi" /></>
                  : <SubmitForm assignmentId={a.id} label="Kumpulkan" />}
              </div>
            );
          })}
        </div>
      </div>

      <div className="card">
        <h3>Kuis</h3>
        <div className="list">
          {(quizzes ?? []).map((q) => {
            const best = bestByQuiz.get(q.id);
            const lesson = Array.isArray(q.lesson) ? q.lesson[0] : q.lesson;
            return (
              <div className="li" key={q.id}>
                <div className={`ico ${best !== undefined && best >= q.pass_score ? 'done' : ''}`}><Icon name="quiz" /></div>
                <div className="grow"><div className="t">{lesson?.title}</div><div className="small mute">Nilai lulus {q.pass_score}</div></div>
                <span className="mono">{best ?? '-'}</span>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
