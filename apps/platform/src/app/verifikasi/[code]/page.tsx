import type { Metadata } from 'next';
import { createClient } from '@/lib/supabase/server';
import { Logo } from '@/components/ui';
import { shortDate } from '@/lib/format';

export const metadata: Metadata = { title: 'Verifikasi sertifikat' };

export default async function VerifyPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const supabase = await createClient();
  const { data } = await supabase.rpc('verify_certificate', { p_code: code.slice(0, 32) });
  const cert = data?.[0];
  return (
    <main className="auth">
      <div className="card">
        <div className="brand" style={{ padding: 0 }}><Logo />ASYM</div>
        {cert ? (
          <>
            <span className="pill ok" style={{ alignSelf: 'flex-start' }}><span className="dot" />Sertifikat valid</span>
            <h1 style={{ fontSize: 24 }}>{cert.full_name}</h1>
            <p>{cert.kind === 'program' ? `Lulus program ${cert.course_title}` : `Menyelesaikan ${cert.level_code} · ${cert.level_title} (${cert.course_title})`}</p>
            <p className="small mute">Diterbitkan {shortDate(cert.issued_at)} · kode <span className="mono">{code}</span></p>
          </>
        ) : (
          <>
            <span className="pill risk" style={{ alignSelf: 'flex-start' }}>Tidak ditemukan</span>
            <p className="mute">Kode <span className="mono">{code}</span> tidak cocok dengan sertifikat ASYM mana pun.</p>
          </>
        )}
      </div>
    </main>
  );
}
