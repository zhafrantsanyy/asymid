import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { getSession } from '@/lib/data';
import { initials, relative } from '@/lib/format';
import { PageHead } from '@/components/ui';
import { PostActions, PostForm } from '../PostForm';

export const metadata: Metadata = { title: 'Circle' };

export default async function ChannelPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { supabase, user, dash } = await getSession();
  const { data: channels } = await supabase.from('channels').select('id, slug, name, description, is_announcement').order('position');
  const channel = channels?.find((c) => c.slug === slug);
  if (!channel) notFound();

  const { data: posts } = await supabase.from('posts')
    .select('id, body, created_at, edited_at, is_pinned, author_id, author:profiles(full_name)')
    .eq('channel_id', channel.id).is('parent_id', null)
    .order('is_pinned', { ascending: false }).order('created_at', { ascending: false }).limit(50);
  const isStaff = dash.role === 'mentor' || dash.role === 'admin';

  return (
    <>
      <PageHead eyebrow="ASYM Circle" title="Komunitas" sub="Bagikan untung dan rugi. Tanpa sinyal, tanpa ajakan beli." />
      <div className="circ">
        <nav className="card" style={{ padding: 12 }} aria-label="Channel">
          <div className="chan">
            {channels?.map((c) => <Link key={c.id} href={`/circle/${c.slug}`} className={c.slug === slug ? 'on' : ''} aria-current={c.slug === slug ? 'page' : undefined}># {c.name}</Link>)}
          </div>
        </nav>
        <div className="card">
          <div><h3># {channel.name}</h3>{channel.description && <p className="small mute">{channel.description}</p>}</div>
          <PostForm channelId={channel.id} slug={channel.slug} disabled={channel.is_announcement && !isStaff ? 'Hanya tim ASYM yang bisa menulis di channel ini.' : undefined} />
          <div className="grid" style={{ gap: 16 }}>
            {posts?.length ? posts.map((p) => {
              const a = Array.isArray(p.author) ? p.author[0] : p.author;
              return (
                <article className="msg" key={p.id}>
                  <div className="av">{initials(a?.full_name)}</div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="between">
                      <div className="who">{a?.full_name ?? 'Member'}<span>{relative(p.created_at)}{p.edited_at ? ' · diedit' : ''}{p.is_pinned ? ' · disematkan' : ''}</span></div>
                      <PostActions postId={p.id} slug={channel.slug} canDelete={p.author_id === user.id || isStaff} />
                    </div>
                    <p style={{ marginTop: 2 }}>{p.body}</p>
                  </div>
                </article>
              );
            }) : <p className="empty">Belum ada pesan. Mulai percakapan pertama.</p>}
          </div>
        </div>
      </div>
    </>
  );
}
