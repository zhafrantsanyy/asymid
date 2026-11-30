import Link from 'next/link';
import type { Metadata } from 'next';
import { getSession } from '@/lib/data';
import { rank } from '@/lib/tiers';
import { PageHead, Upsell } from '@/components/ui';
import { ILCalculator, RangeCopilot, RangeSimulator } from './LabTools';

export const metadata: Metadata = { title: 'Lab' };

const TABS = [['il', 'Kalkulator IL'], ['range', 'Simulator range'], ['copilot', 'Range copilot']] as const;

export default async function LabPage({ searchParams }: { searchParams: Promise<{ tool?: string }> }) {
  const { dash } = await getSession();
  const tool = (await searchParams).tool ?? 'il';
  const pro = rank(dash.tier) >= 1;
  return (
    <>
      <PageHead eyebrow="ASYM Lab" title="Tools" sub="Hitung dulu, baru masuk." />
      <nav className="tabs" aria-label="Pilih tool">
        {TABS.map(([k, label]) => (
          <Link key={k} href={`/lab?tool=${k}`} className={tool === k ? 'on' : ''} aria-current={tool === k ? 'page' : undefined}>
            {label}{k !== 'il' && !pro ? ' · Pro' : ''}
          </Link>
        ))}
      </nav>
      {tool === 'il' ? <ILCalculator />
        : !pro ? <Upsell title="Lab Pro" body="Simulator range dan Range copilot terbuka mulai tier Circle." need="Circle" />
        : tool === 'range' ? <RangeSimulator /> : <RangeCopilot canUseAgent={dash.agent.eligible} />}
    </>
  );
}
