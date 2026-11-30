'use client';
import { useActionState, useState } from 'react';
import { gradeSubmission, submitAssignment, type SubmitState } from './actions';
import { SubmitButton } from '@/components/SubmitButton';

export function SubmitForm({ assignmentId, initial, label }: { assignmentId: string; initial?: { content: string; link_url: string | null }; label: string }) {
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState<SubmitState, FormData>(submitAssignment, {});
  if (!open) return <button className="btn sm pri" onClick={() => setOpen(true)}>{label}</button>;
  if (state.ok) return <span className="pill ok">Terkirim</span>;
  return (
    <form action={action} className="grid" style={{ gap: 10, width: '100%' }}>
      <input type="hidden" name="assignment_id" value={assignmentId} />
      <label className="f" htmlFor={`c-${assignmentId}`}>Jawaban: langkah, angka, dan alasanmu
        <textarea id={`c-${assignmentId}`} name="content" required maxLength={10000} defaultValue={initial?.content} />
      </label>
      <label className="f" htmlFor={`l-${assignmentId}`}>Link pendukung (opsional: transaksi, spreadsheet, screenshot)
        <input id={`l-${assignmentId}`} name="link_url" type="url" defaultValue={initial?.link_url ?? ''} placeholder="https://" />
      </label>
      {state.error && <p className="err" role="alert">{state.error}</p>}
      <div className="row"><SubmitButton pendingText="Mengirim...">Kirim</SubmitButton><button type="button" className="btn ghost" onClick={() => setOpen(false)}>Batal</button></div>
    </form>
  );
}

export function GradeForm({ submissionId }: { submissionId: string }) {
  const [state, action] = useActionState<SubmitState, FormData>(gradeSubmission, {});
  if (state.ok) return <span className="pill ok">Tersimpan</span>;
  return (
    <form action={action} className="grid" style={{ gap: 8, width: '100%' }}>
      <input type="hidden" name="submission_id" value={submissionId} />
      <div className="grid g2">
        <label className="f" htmlFor={`s-${submissionId}`}>Nilai (0–100)<input id={`s-${submissionId}`} name="score" type="number" min={0} max={100} /></label>
        <label className="chk" htmlFor={`r-${submissionId}`} style={{ borderBottom: 0, alignSelf: 'end' }}><input id={`r-${submissionId}`} type="checkbox" name="return" /><span>Kembalikan untuk revisi</span></label>
      </div>
      <label className="f" htmlFor={`fb-${submissionId}`}>Feedback<textarea id={`fb-${submissionId}`} name="feedback" required /></label>
      {state.error && <p className="err" role="alert">{state.error}</p>}
      <SubmitButton>Simpan nilai</SubmitButton>
    </form>
  );
}
