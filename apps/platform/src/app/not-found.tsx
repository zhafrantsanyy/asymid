import Link from 'next/link';
import { Logo } from '@/components/ui';

export default function NotFound() {
  return (
    <main className="auth">
      <div className="card">
        <div className="brand" style={{ padding: 0 }}><Logo />ASYM</div>
        <h1 style={{ fontSize: 24 }}>Halaman tidak ditemukan</h1>
        <p className="mute">Link ini salah atau halamannya sudah dipindah.</p>
        <Link className="btn pri" href="/beranda" style={{ alignSelf: 'flex-start' }}>Kembali ke Beranda</Link>
      </div>
    </main>
  );
}
