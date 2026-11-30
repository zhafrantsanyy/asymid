import { redirect } from 'next/navigation';
import { getSession } from '@/lib/data';
import { rank } from '@/lib/tiers';
import { PageHead, Upsell } from '@/components/ui';

export default async function CircleIndex() {
  const { supabase, dash } = await getSession();
  if (rank(dash.tier) < 1) {
    return <><PageHead eyebrow="ASYM Circle" title="Komunitas" /><Upsell title="Gabung ASYM Circle" body="Diskusi posisi, office hour mingguan, dan review strategi bersama praktisi." need="Circle" /></>;
  }
  const { data } = await supabase.from('channels').select('slug').order('position').limit(2);
  const first = data?.find((c) => c.slug !== 'pengumuman') ?? data?.[0];
  if (!first) return <p className="empty">Belum ada channel.</p>;
  redirect(`/circle/${first.slug}`);
}
