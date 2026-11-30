'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';

export interface PostState { ok?: number; error?: string }

export async function createPost(prev: PostState, form: FormData): Promise<PostState> {
  const body = String(form.get('body') ?? '').trim();
  const channelId = String(form.get('channel_id') ?? '');
  const slug = String(form.get('slug') ?? '');
  if (!body) return { error: 'Tulis pesan dulu.' };
  if (body.length > 4000) return { error: 'Maksimal 4.000 karakter.' };
  const supabase = await createClient();
  const { error } = await supabase.from('posts').insert({ channel_id: channelId, body });
  if (error) return { error: 'Pesan belum bisa dikirim di channel ini.' };
  revalidatePath(`/circle/${slug}`);
  return { ok: (prev.ok ?? 0) + 1 };
}

export async function deletePost(postId: string, slug: string) {
  const supabase = await createClient();
  await supabase.from('posts').delete().eq('id', postId);
  revalidatePath(`/circle/${slug}`);
}

export async function reportPost(postId: string) {
  const supabase = await createClient();
  const { error } = await supabase.from('post_reports').insert({ post_id: postId, reason: 'Dilaporkan dari Circle' });
  return { ok: !error || error.code === '23505' };
}
