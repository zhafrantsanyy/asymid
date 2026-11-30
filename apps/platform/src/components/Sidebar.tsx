'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon, Logo, type IconName } from './ui';

export interface NavItem { href: string; label: string; icon: IconName; group?: string; locked?: boolean }

export function Sidebar({ items, name, tierName, initials }: { items: NavItem[]; name: string; tierName: string; initials: string }) {
  const path = usePathname();
  return (
    <aside className="side">
      <Link href="/beranda" className="brand"><Logo />ASYM</Link>
      <nav className="nav" aria-label="Menu utama">
        {items.map((it) => {
          const on = path === it.href || path.startsWith(it.href + '/');
          return (
            <div key={it.href} style={{ display: 'contents' }}>
              {it.group && <div className="grp">{it.group}</div>}
              <Link href={it.href} className={on ? 'on' : undefined} aria-current={on ? 'page' : undefined}>
                <Icon name={it.icon} />{it.label}
                {it.locked && <span className="lock" aria-label="terkunci"><Icon name="lock" size={13} /></span>}
              </Link>
            </div>
          );
        })}
      </nav>
      <div className="side-foot">
        <div className="av">{initials}</div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 600, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</div>
          <div className="small mute">Tier {tierName}</div>
        </div>
      </div>
    </aside>
  );
}
