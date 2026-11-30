'use client';
import { useActionState, useEffect, useRef, useState, useTransition } from 'react';
import { createPost, deletePost, reportPost, type PostState } from './actions';
import { SubmitButton } from '@/components/SubmitButton';

export function PostForm({ channelId, slug, disabled }: { channelId: string; slug: string; disabled?: string }) {
  const [state, action] = useActionState<PostState, FormData>(createPost, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state.ok) ref.current?.reset(); }, [state.ok]);
  if (disabled) return <p className="small mute">{disabled}</p>;
  return (
    <form ref={ref} action={action} className="grid" style={{ gap: 8 }}>
      <input type="hidden" name="channel_id" value={channelId} />
      <input type="hidden" name="slug" value={slug} />
      <label className="f" htmlFor="post-body">Tulis di #{slug}<textarea id="post-body" name="body" maxLength={4000} required placeholder="Bagikan posisi, untung dan ruginya. Tanpa sinyal, tanpa ajakan beli." style={{ minHeight: 80 }} /></label>
      {state.error && <p className="err" role="alert">{state.error}</p>}
      <div><SubmitButton pendingText="Mengirim...">Kirim</SubmitButton></div>
    </form>
  );
}

export function PostActions({ postId, slug, canDelete }: { postId: string; slug: string; canDelete: boolean }) {
  const [pending, start] = useTransition();
  const [reported, setReported] = useState(false);
  const [confirm, setConfirm] = useState(false);
  return (
    <span className="row small" style={{ gap: 6 }}>
      {canDelete && (confirm
        ? <button className="btn sm danger" disabled={pending} onClick={() => start(() => deletePost(postId, slug))}>Yakin hapus?</button>
        : <button className="btn sm ghost" onClick={() => setConfirm(true)}>Hapus</button>)}
      {!canDelete && (reported ? <span className="mute">Dilaporkan</span>
        : <button className="btn sm ghost" disabled={pending} onClick={() => start(async () => { const r = await reportPost(postId); setReported(r.ok); })}>Laporkan</button>)}
    </span>
  );
}
