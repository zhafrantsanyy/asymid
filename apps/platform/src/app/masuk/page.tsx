import type { Metadata } from 'next';
import { Logo } from '@/components/ui';
import { LoginForm } from './LoginForm';

export const metadata: Metadata = { title: 'Masuk' };

const ERRORS: Record<string, string> = {
  link: 'Link masuk sudah kedaluwarsa atau sudah dipakai. Minta link baru.',
};

export default async function MasukPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const sp = await searchParams;
  const next = sp.next?.startsWith('/') && !sp.next.startsWith('//') ? sp.next : '/beranda';
  return (
    <main className="auth">
      <div className="card">
        <div className="brand" style={{ padding: 0 }}><Logo />ASYM</div>
        <div>
          <h1 style={{ fontSize: 24 }}>Masuk ke ASYM</h1>
          <p className="mute" style={{ marginTop: 4 }}>Small Input. Exponential Potential.</p>
        </div>
        <LoginForm next={next} error={sp.error ? ERRORS[sp.error] ?? ERRORS.link : undefined} />
      </div>
    </main>
  );
}
