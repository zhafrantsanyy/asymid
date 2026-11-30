'use client';
import { useActionState, useState } from 'react';
import { sendMagicLink, signInWithPassword, type AuthState } from './actions';
import { SubmitButton } from '@/components/SubmitButton';

export function LoginForm({ next, error }: { next: string; error?: string }) {
  const [mode, setMode] = useState<'link' | 'password'>('link');
  const [linkState, linkAction] = useActionState<AuthState, FormData>(sendMagicLink, {});
  const [pwState, pwAction] = useActionState<AuthState, FormData>(signInWithPassword, {});

  if (linkState.sent) {
    return (
      <div className="note" role="status">
        Link masuk sudah dikirim ke <b style={{ color: 'var(--paper)' }}>{linkState.sent}</b>. Buka email itu di perangkat ini. Link berlaku 1 jam.
      </div>
    );
  }

  return (
    <>
      <div className="tabs" role="tablist">
        <button type="button" role="tab" aria-selected={mode === 'link'} className={mode === 'link' ? 'on' : ''} onClick={() => setMode('link')}>Link via email</button>
        <button type="button" role="tab" aria-selected={mode === 'password'} className={mode === 'password' ? 'on' : ''} onClick={() => setMode('password')}>Password</button>
      </div>
      {error && <p className="err" role="alert">{error}</p>}
      {mode === 'link' ? (
        <form action={linkAction} className="grid" style={{ gap: 12 }}>
          <input type="hidden" name="next" value={next} />
          <label className="f" htmlFor="email-link">Email<input id="email-link" name="email" type="email" autoComplete="email" required placeholder="nama@email.com" /></label>
          {linkState.error && <p className="err" role="alert">{linkState.error}</p>}
          <SubmitButton pendingText="Mengirim...">Kirim link masuk</SubmitButton>
          <p className="small mute">Belum punya akun? Link yang sama akan membuat akun gratis.</p>
        </form>
      ) : (
        <form action={pwAction} className="grid" style={{ gap: 12 }}>
          <input type="hidden" name="next" value={next} />
          <label className="f" htmlFor="email-pw">Email<input id="email-pw" name="email" type="email" autoComplete="email" required /></label>
          <label className="f" htmlFor="pw">Password<input id="pw" name="password" type="password" autoComplete="current-password" required /></label>
          {pwState.error && <p className="err" role="alert">{pwState.error}</p>}
          <SubmitButton pendingText="Masuk...">Masuk</SubmitButton>
        </form>
      )}
    </>
  );
}
