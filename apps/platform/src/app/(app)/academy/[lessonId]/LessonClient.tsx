'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { setLessonDone, submitQuiz, type QuizResult } from '../actions';

export function DoneButton({ lessonId, done, nextHref }: { lessonId: string; done: boolean; nextHref?: string }) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string>();
  const router = useRouter();
  return (
    <div className="row">
      {err && <span className="err">{err}</span>}
      <button className={done ? 'btn ghost' : 'btn pri'} disabled={pending} onClick={() => start(async () => {
        const r = await setLessonDone(lessonId, !done);
        if (r.error) return setErr(r.error);
        if (!done && nextHref) router.push(nextHref); else router.refresh();
      })}>
        {pending ? 'Menyimpan...' : done ? 'Tandai belum selesai' : 'Tandai selesai'}
      </button>
    </div>
  );
}

interface Q { id: string; position: number; prompt: string; options: string[] }

export function QuizForm({ quizId, questions, passScore, best }: { quizId: string; questions: Q[]; passScore: number; best: number | null }) {
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [result, setResult] = useState<QuizResult>();
  const [err, setErr] = useState<string>();
  const [pending, start] = useTransition();
  const router = useRouter();
  const complete = questions.every((q) => answers[q.position] !== undefined);

  const submit = () => start(async () => {
    setErr(undefined);
    const arr = questions.map((q) => answers[q.position]!);
    const r = await submitQuiz(quizId, arr);
    if (r.error) return setErr(r.error);
    setResult(r.result);
    router.refresh();
  });

  return (
    <div className="card">
      <div className="between">
        <span className="eyebrow">{questions.length} soal · nilai lulus {passScore}</span>
        {best !== null && <span className="pill">Nilai terbaik {best}</span>}
      </div>
      {questions.map((q) => {
        const wrong = result?.wrong_positions.includes(q.position);
        return (
          <fieldset key={q.id} style={{ border: 0, padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <legend style={{ fontWeight: 600, marginBottom: 8 }}>{q.position}. {q.prompt}</legend>
            {q.options.map((o, i) => {
              const on = answers[q.position] === i;
              return (
                <button type="button" key={i} disabled={!!result || pending}
                  className={`opt ${on ? (result ? (wrong ? 'bad' : 'on') : 'on') : ''}`}
                  aria-pressed={on} onClick={() => setAnswers((a) => ({ ...a, [q.position]: i }))}>{o}</button>
              );
            })}
            {result && <span className={`small ${wrong ? 'neg' : 'pos'}`}>{wrong ? 'Belum tepat' : 'Benar'}</span>}
          </fieldset>
        );
      })}
      {err && <p className="err" role="alert">{err}</p>}
      {result ? (
        <div className={`note ${result.passed ? '' : 'risk'}`} role="status">
          Nilai kamu <b style={{ color: 'var(--paper)' }}>{result.score}</b>. {result.passed ? 'Lulus.' : `Belum lulus (minimal ${result.pass_score}). Sisa percobaan hari ini: ${result.attempts_left}.`}
          {!result.passed && result.attempts_left > 0 && <> <button className="btn sm" style={{ marginLeft: 8 }} onClick={() => { setResult(undefined); setAnswers({}); }}>Coba lagi</button></>}
        </div>
      ) : (
        <button className="btn pri" style={{ alignSelf: 'flex-start' }} disabled={!complete || pending} onClick={submit}>{pending ? 'Menilai...' : 'Kirim jawaban'}</button>
      )}
    </div>
  );
}
