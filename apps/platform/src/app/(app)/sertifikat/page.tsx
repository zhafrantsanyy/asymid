import Link from 'next/link';
import type { Metadata } from 'next';
import { getSession } from '@/lib/data';
import { rank } from '@/lib/tiers';
import { shortDate } from '@/lib/format';
import { PageHead, Progress, Upsell } from '@/components/ui';

export const metadata: Metadata = { title: 'Sertifikat' };

export default async function SertifikatPage() {
  const { supabase, user, dash } = await getSession();
  if (rank(dash.tier) < 2) {
    return <><PageHead title="Sertifikat" /><Upsell title="Sertifikat LP Mastery" body="Badge per level dan sertifikat program yang bisa diverifikasi lewat link publik." need="Academy" /></>;
  }
  const [{ data: levels }, { data: certs }] = await Promise.all([
    supabase.from('levels').select('id, code, title, position').order('position'),
    supabase.from('certificates').select('level_id, kind, verify_code, issued_at').eq('user_id', user.id),
  ]);
  const byLevel = new Map((certs ?? []).filter((c) => c.kind === 'level').map((c) => [c.level_id, c]));
  const program = (certs ?? []).find((c) => c.kind === 'program');

  return (
    <>
      <PageHead title="Sertifikat" sub="Badge otomatis terbit saat semua pelajaran satu level selesai." />
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))' }}>
        {(levels ?? []).map((l) => {
          const c = byLevel.get(l.id);
          return (
            <div className="card" key={l.id}>
              <span className={`code ${c ? 'done' : ''}`}>{l.code}</span>
              <div style={{ fontWeight: 600 }}>{l.title}</div>
              {c ? <Link className="pill ok" style={{ alignSelf: 'flex-start' }} href={`/verifikasi/${c.verify_code}`}>Didapat {shortDate(c.issued_at)}</Link> : <span className="pill" style={{ alignSelf: 'flex-start' }}>Belum</span>}
            </div>
          );
        })}
      </div>
      <div className="card">
        <span className="eyebrow">Sertifikat program</span>
        <h3>LP Mastery{dash.cohort ? ` · ${dash.cohort.name}` : ''}</h3>
        {program ? (
          <p>Terbit {shortDate(program.issued_at)}. Link verifikasi: <Link href={`/verifikasi/${program.verify_code}`} className="mono" style={{ color: 'var(--lime)' }}>/verifikasi/{program.verify_code}</Link></p>
        ) : (
          <>
            <p className="mute">Diterbitkan mentor setelah proyek akhir dan presentasi L4 lulus.</p>
            <Progress value={dash.progress.done} total={dash.progress.total} />
          </>
        )}
      </div>
    </>
  );
}
