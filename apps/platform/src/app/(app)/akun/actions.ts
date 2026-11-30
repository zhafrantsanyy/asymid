'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import type { Tier, Role } from '@/lib/types';

export interface FormState { ok?: number; error?: string }

export async function updateProfile(prev: FormState, form: FormData): Promise<FormState> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: 'Sesi habis. Masuk lagi.' };
  const fullName = String(form.get('full_name') ?? '').trim().slice(0, 80);
  const timezone = String(form.get('timezone') ?? 'Asia/Jakarta');
  const flags = ['notify_live', 'notify_feedback', 'notify_agent_report', 'notify_agent_alert'] as const;
  const settings = Object.fromEntries(flags.map((f) => [f, form.get(f) === 'on'])) as Record<(typeof flags)[number], boolean>;
  const [a, b] = await Promise.all([
    supabase.from('profiles').update({ full_name: fullName || null }).eq('id', user.id),
    supabase.from('user_settings').update({ timezone, ...settings }).eq('user_id', user.id),
  ]);
  if (a.error || b.error) return { error: 'Belum bisa disimpan. Coba lagi.' };
  revalidatePath('/', 'layout');
  return { ok: (prev.ok ?? 0) + 1 };
}

export async function markAllRead() {
  const supabase = await createClient();
  await supabase.from('notifications').update({ read_at: new Date().toISOString() }).is('read_at', null);
  revalidatePath('/', 'layout');
}

export async function adminSetMembership(prev: FormState, form: FormData): Promise<FormState> {
  const supabase = await createClient();
  const periodEnd = String(form.get('period_end') ?? '');
  const cohort = String(form.get('cohort_id') ?? '');
  const { error } = await supabase.rpc('admin_set_membership', {
    p_email: String(form.get('email') ?? '').trim(),
    p_tier: String(form.get('tier')) as Tier,
    p_role: (String(form.get('role') ?? '') || undefined) as Role | undefined,
    p_cohort: cohort || undefined,
    p_period_end: periodEnd ? new Date(`${periodEnd}T23:59:59+07:00`).toISOString() : undefined,
  });
  if (error) return { error: error.message };
  return { ok: (prev.ok ?? 0) + 1 };
}
