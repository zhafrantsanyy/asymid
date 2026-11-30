import { cache } from 'react';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import type { Dashboard } from '@/lib/types';

/** Signed-in user + dashboard summary, deduplicated per request. */
export const getSession = cache(async () => {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/masuk');
  const { data, error } = await supabase.rpc('get_dashboard');
  if (error) throw new Error(error.message);
  return { supabase, user, dash: data as unknown as Dashboard };
});
