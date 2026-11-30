'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';

export async function setLessonDone(lessonId: string, done: boolean) {
  const supabase = await createClient();
  const { error } = done
    ? await supabase.from('lesson_progress').insert({ lesson_id: lessonId })
    : await supabase.from('lesson_progress').delete().eq('lesson_id', lessonId);
  if (error && error.code !== '23505') return { error: 'Belum bisa disimpan. Coba lagi.' };
  revalidatePath('/', 'layout');
  return {};
}

export interface QuizResult { score: number; passed: boolean; pass_score: number; wrong_positions: number[]; attempts_left: number }

export async function submitQuiz(quizId: string, answers: number[]): Promise<{ result?: QuizResult; error?: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('submit_quiz', { p_quiz: quizId, p_answers: answers });
  if (error) return { error: error.message };
  revalidatePath('/', 'layout');
  return { result: data as unknown as QuizResult };
}
