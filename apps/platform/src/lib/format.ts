const TZ = 'Asia/Jakarta';

export const num = (n: number, d = 0) =>
  n.toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d });

export const usd = (n: number, d = 0) => `$${num(n, d)}`;

export function dateParts(iso: string) {
  const d = new Date(iso);
  return {
    day: d.toLocaleDateString('id-ID', { day: '2-digit', timeZone: TZ }),
    month: d.toLocaleDateString('id-ID', { month: 'short', timeZone: TZ }),
    weekday: d.toLocaleDateString('id-ID', { weekday: 'short', timeZone: TZ }),
    time: d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ }).replace(':', '.'),
  };
}

export function dateTime(iso: string) {
  const p = dateParts(iso);
  return `${p.weekday}, ${p.day} ${p.month} · ${p.time} WIB`;
}

export function shortDate(iso: string) {
  return new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: TZ });
}

export function relative(iso: string) {
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return 'baru saja';
  if (diff < 3600) return `${Math.floor(diff / 60)} menit lalu`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} jam lalu`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)} hari lalu`;
  return shortDate(iso);
}

export const KIND_LABEL: Record<string, string> = { video: 'Video', practice: 'Praktik', quiz: 'Kuis', live: 'Sesi live' };

export function initials(name: string | null | undefined) {
  return (name ?? '?').split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0]!.toUpperCase()).join('') || '?';
}
