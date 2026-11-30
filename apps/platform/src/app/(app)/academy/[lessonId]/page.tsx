import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getSession } from '@/lib/data';
import { rank } from '@/lib/tiers';
import { KIND_LABEL } from '@/lib/format';
import { Icon, PageHead, Upsell } from '@/components/ui';
import { DoneButton, QuizForm } from './LessonClient';

const UUID = /^[0-9a-f-]{36}$/i;

function embedUrl(url: string) {
  const yt = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([\w-]{11})/);
  if (yt) return `https://www.youtube-nocookie.com/embed/${yt[1]}`;
  const vimeo = url.match(/vimeo\.com\/(\d+)/);
  if (vimeo) return `https://player.vimeo.com/video/${vimeo[1]}`;
  return url;
}

export default async function LessonPage({ params }: { params: Promise<{ lessonId: string }> }) {
  const { lessonId } = await params;
  if (!UUID.test(lessonId)) notFound();
  const { supabase, dash } = await getSession();

  const { data: lesson } = await supabase.from('lessons')
    .select('id, title, kind, duration_min, position, is_free_preview, is_agent_gate, level:levels(id, code, title, position, course_id)')
    .eq('id', lessonId).single();
  if (!lesson || !lesson.level) notFound();
  const level = Array.isArray(lesson.level) ? lesson.level[0]! : lesson.level;
  const canAccess = lesson.is_free_preview || rank(dash.tier) >= 2;

  // neighbours for prev/next navigation
  const { data: siblings } = await supabase.from('lessons')
    .select('id, position, is_free_preview, level:levels!inner(position, course_id)')
    .eq('level.course_id', level.course_id);
  const ordered = (siblings ?? []).map((s) => ({ ...s, lp: (Array.isArray(s.level) ? s.level[0] : s.level)!.position }))
    .sort((a, b) => a.lp - b.lp || a.position - b.position);
  const idx = ordered.findIndex((s) => s.id === lesson.id);
  const usable = (s?: (typeof ordered)[number]) => s && (s.is_free_preview || rank(dash.tier) >= 2) ? s : undefined;
  const prev = usable(ordered[idx - 1]);
  const next = usable(ordered[idx + 1]);

  const head = (
    <>
      <div className="row"><Link className="btn ghost sm" href="/academy">← Kurikulum</Link><span className="small mute">{level.code} · {level.title}</span></div>
      <PageHead title={lesson.title} sub={`${KIND_LABEL[lesson.kind]} · ${lesson.duration_min} menit`} />
    </>
  );
  if (!canAccess) return <>{head}<Upsell title="Pelajaran ini untuk peserta Academy" body="Upgrade ke Academy untuk membuka semua 27 pelajaran, kuis, tugas, dan live review." need="Academy" /></>;

  const [{ data: content }, { data: prog }] = await Promise.all([
    supabase.from('lesson_content').select('video_url, body_md, resources').eq('lesson_id', lesson.id).maybeSingle(),
    supabase.from('lesson_progress').select('lesson_id').eq('lesson_id', lesson.id).maybeSingle(),
  ]);
  const isDone = !!prog;

  let quiz: React.ReactNode = null;
  if (lesson.kind === 'quiz') {
    const { data: qz } = await supabase.from('quizzes').select('id, pass_score, quiz_questions(id, position, prompt, options)').eq('lesson_id', lesson.id).single();
    const { data: attempts } = qz ? await supabase.from('quiz_attempts').select('score').eq('quiz_id', qz.id) : { data: [] };
    const best = attempts?.length ? Math.max(...attempts.map((a) => a.score)) : null;
    quiz = qz ? (
      <QuizForm quizId={qz.id} passScore={qz.pass_score} best={best}
        questions={[...qz.quiz_questions].sort((a, b) => a.position - b.position).map((q) => ({ ...q, options: q.options as string[] }))} />
    ) : <p className="empty">Soal belum diunggah.</p>;
  }

  const resources = Array.isArray(content?.resources) ? (content!.resources as { label: string; url: string }[]) : [];

  return (
    <>
      {head}
      {lesson.is_agent_gate && <div className="note">Lulus ujian ini (nilai minimal 80) membuka akses ASYM Agent untuk tier Academy dan Private.</div>}
      {lesson.kind === 'quiz' ? quiz : (
        <>
          <div className="player">
            {content?.video_url
              ? <iframe src={embedUrl(content.video_url)} title={lesson.title} allow="encrypted-media; picture-in-picture; fullscreen" />
              : <div className="mute small" style={{ textAlign: 'center', padding: 16 }}><Icon name="video" size={28} /><p>Video segera diunggah.</p></div>}
          </div>
          <div className="card flat">
            {content?.body_md ? <div className="prose">{content.body_md}</div> : <p className="mute">Ringkasan materi dan lembar kerja segera tersedia di sini.</p>}
            {resources.length > 0 && <div className="row">{resources.map((r) => <a key={r.url} className="pill" href={r.url} target="_blank" rel="noreferrer"><Icon name="doc" size={13} />{r.label}</a>)}</div>}
          </div>
        </>
      )}
      <div className="between">
        {prev ? <Link className="btn ghost" href={`/academy/${prev.id}`}>← Sebelumnya</Link> : <span />}
        <div className="row">
          {lesson.kind !== 'quiz' && <DoneButton lessonId={lesson.id} done={isDone} nextHref={next ? `/academy/${next.id}` : undefined} />}
          {next && <Link className="btn" href={`/academy/${next.id}`}>Berikutnya →</Link>}
        </div>
      </div>
    </>
  );
}
