'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';

export interface SubmitState { ok?: boolean; error?: string }

export async function submitAssignment(_: SubmitState, form: FormData): Promise<SubmitState> {
  const assignmentId = String(form.get('assignment_id') ?? '');
  const content = String(form.get('content') ?? '').trim();
  const link = String(form.get('link_url') ?? '').trim() || null;
  if (!content) return { error: 'Isi jawaban dulu.' };
  if (link && !/^https?:\/\//.test(link)) return { error: 'Link harus diawali http:// atau https://' };

  const supabase = await createClient();
  const { data: existing } = await supabase.from('submissions').select('id, status').eq('assignment_id', assignmentId).maybeSingle();
  const { error } = existing
    ? await supabase.from('submissions').update({ content, link_url: link }).eq('id', existing.id)
    : await supabase.from('submissions').insert({ assignment_id: assignmentId, content, link_url: link });
  if (error) return { error: existing?.status === 'graded' ? 'Tugas yang sudah dinilai tidak bisa diubah.' : 'Belum bisa dikirim. Coba lagi.' };
  revalidatePath('/tugas');
  revalidatePath('/beranda');
  return { ok: true };
}

export async function gradeSubmission(_: SubmitState, form: FormData): Promise<SubmitState> {
  const supabase = await createClient();
  const score = Number(form.get('score'));
  const giveBack = form.get('return') === 'on';
  const { error } = await supabase.rpc('grade_submission', {
    p_submission: String(form.get('submission_id')),
    p_score: giveBack ? 0 : Math.max(0, Math.min(100, Math.round(score))),
    p_feedback: String(form.get('feedback') ?? '').trim(),
    p_return: giveBack,
  });
  if (error) return { error: error.message };
  revalidatePath('/tugas');
  return { ok: true };
}
