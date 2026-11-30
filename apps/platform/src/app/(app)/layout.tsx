import Link from 'next/link';
import { getSession } from '@/lib/data';
import { TIERS, rank } from '@/lib/tiers';
import { initials } from '@/lib/format';
import { Sidebar, type NavItem } from '@/components/Sidebar';
import { Icon } from '@/components/ui';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { supabase, user, dash } = await getSession();
  const r = rank(dash.tier);
  const { count: unread } = await supabase.from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null);

  const items: NavItem[] = [
    { href: '/beranda', label: 'Beranda', icon: 'home', group: 'Belajar' },
    { href: '/academy', label: 'Academy', icon: 'book' },
    { href: '/jadwal', label: 'Jadwal live', icon: 'cal', locked: r < 1 },
    { href: '/tugas', label: 'Tugas & kuis', icon: 'task', locked: r < 2 },
    { href: '/sertifikat', label: 'Sertifikat', icon: 'cert', locked: r < 2 },
    { href: '/lab', label: 'Lab', icon: 'lab', group: 'Tools & komunitas' },
    { href: '/circle', label: 'Circle', icon: 'circle', locked: r < 1 },
    { href: '/agent', label: 'Agent', icon: 'agent', locked: !dash.agent.eligible },
    { href: '/akun', label: 'Akun & paket', icon: 'user', group: 'Akun' },
  ];
  const name = dash.full_name || user.email || 'Member';

  return (
    <div className="app">
      <Sidebar items={items} name={name} tierName={TIERS[dash.tier].name} initials={initials(name)} />
      <div className="main">
        <header className="top">
          <div className="row small mute">
            <span className="pill ok">{TIERS[dash.tier].name}</span>
            {dash.cohort && <span>{dash.cohort.name} · minggu {dash.cohort.week} dari {dash.cohort.weeks_total}</span>}
            {(dash.role === 'mentor' || dash.role === 'admin') && <span className="pill warn">{dash.role === 'admin' ? 'Admin' : 'Mentor'}</span>}
          </div>
          <div className="row">
            <Link href="/akun#notifikasi" className="btn ghost sm" aria-label={`Notifikasi, ${unread ?? 0} belum dibaca`}>
              <Icon name="bell" size={15} />{unread ? <span className="mono">{unread}</span> : null}
            </Link>
            <form action="/auth/keluar" method="post"><button className="btn ghost sm" type="submit">Keluar</button></form>
          </div>
        </header>
        <main className="content">{children}</main>
      </div>
    </div>
  );
}
