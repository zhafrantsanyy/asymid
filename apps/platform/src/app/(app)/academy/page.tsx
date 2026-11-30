import Link from 'next/link';
import type { Metadata } from 'next';
import { getSession } from '@/lib/data';
import { rank } from '@/lib/tiers';
import { KIND_LABEL } from '@/lib/format';
import { Icon, KIND_ICON, PageHead, Progress } from '@/components/ui';

export const metadata: Metadata = { title: 'Academy' };

export default async function AcademyPage() {
  const { supabase, dash } = await getSession();
  const [{ data: course }, { data: progress }] = await Promise.all([
    supabase.from('courses')
      .select('id, title, description, levels(id, code, title, weeks_label, position, lessons(id, title, kind, duration_min, position, is_free_preview, is_agent_gate))')
      .eq('slug', 'lp-mastery').single(),
    supabase.from('lesson_progress').select('lesson_id'),
  ]);
  if (!course) return <p className="empty">Kursus belum tersedia.</p>;

  const done = new Set((progress ?? []).map((p) => p.lesson_id));
  const hasAccess = rank(dash.tier) >= 2;
  const levels = [...course.levels].sort((a, b) => a.position - b.position).map((l) => ({ ...l, lessons: [...l.lessons].sort((a, b) => a.position - b.position) }));
  const all = levels.flatMap((l) => l.lessons);
  const nextId = all.find((l) => !done.has(l.id) && (hasAccess || l.is_free_preview))?.id;
  const openLevel = levels.find((l) => l.lessons.some((x) => x.id === nextId))?.id ?? levels[0]?.id;

  return (
    <>
      <PageHead eyebrow="ASYM Academy" title={course.title} sub={`12 minggu · ${levels.length} level · ${all.length} pelajaran`}
        right={<div style={{ minWidth: 220 }}><div className="between small"><span className="mute">Progres</span><span className="mono">{done.size}/{all.length}</span></div><div style={{ marginTop: 6 }}><Progress value={done.size} total={all.length} /></div></div>} />
      {!hasAccess && <div className="note">Paket kamu sekarang hanya membuka 2 pelajaran pertama. <Link href="/akun#paket" style={{ color: 'var(--lime)' }}>Lihat paket Academy</Link>.</div>}
      <div className="grid" style={{ gap: 12 }}>
        {levels.map((lv) => {
          const d = lv.lessons.filter((x) => done.has(x.id)).length;
          const st = d === lv.lessons.length ? 'done' : lv.lessons.some((x) => x.id === nextId) ? 'now' : '';
          const gate = lv.lessons.find((x) => x.is_agent_gate);
          return (
            <details className="lvl" key={lv.id} open={lv.id === openLevel}>
              <summary>
                <span className={`code ${st}`}>{lv.code}</span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontFamily: 'var(--f-display)', fontWeight: 600, fontSize: 17 }}>{lv.title}</span>
                  <span className="small mute">{lv.weeks_label} · {d}/{lv.lessons.length} selesai</span>
                </span>
                {gate && <span className={`pill ${done.has(gate.id) ? 'ok' : ''}`}>{done.has(gate.id) ? 'Lulus · Agent terbuka' : 'Syarat Agent'}</span>}
              </summary>
              <div className="lvl-b">
                {lv.lessons.map((l) => {
                  const isDone = done.has(l.id);
                  const locked = !hasAccess && !l.is_free_preview;
                  const isNext = l.id === nextId;
                  return (
                    <Link key={l.id} href={`/academy/${l.id}`} className={`lesson ${locked ? 'off' : ''}`} aria-disabled={locked} tabIndex={locked ? -1 : undefined}>
                      <span className={`ico ${isDone ? 'done' : isNext ? 'now' : ''}`}><Icon name={isDone ? 'check' : locked ? 'lock' : KIND_ICON[l.kind]} /></span>
                      <span className="grow"><span className="t" style={{ display: 'block' }}>{l.title}</span><span className="small mute">{KIND_LABEL[l.kind]} · {l.duration_min} menit</span></span>
                      {isNext && <span className="pill ok">Berikutnya</span>}
                    </Link>
                  );
                })}
              </div>
            </details>
          );
        })}
      </div>
    </>
  );
}
