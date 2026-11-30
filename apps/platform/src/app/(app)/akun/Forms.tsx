'use client';
import { useActionState, useTransition } from 'react';
import { adminSetMembership, markAllRead, updateProfile, type FormState } from './actions';
import { SubmitButton } from '@/components/SubmitButton';
import { TIERS } from '@/lib/tiers';

interface Settings { timezone: string; notify_live: boolean; notify_feedback: boolean; notify_agent_report: boolean; notify_agent_alert: boolean }

export function ProfileForm({ fullName, email, settings }: { fullName: string; email: string; settings: Settings }) {
  const [state, action] = useActionState<FormState, FormData>(updateProfile, {});
  const flags: [keyof Settings, string][] = [
    ['notify_live', 'Pengingat sesi live'], ['notify_feedback', 'Feedback tugas'],
    ['notify_agent_report', 'Laporan harian Agent'], ['notify_agent_alert', 'Peringatan Agent (keluar range, berhenti otomatis)'],
  ];
  return (
    <form action={action} className="grid g2">
      <div className="card">
        <h3>Profil</h3>
        <label className="f" htmlFor="p-name">Nama tampilan<input id="p-name" name="full_name" type="text" maxLength={80} defaultValue={fullName} /></label>
        <label className="f" htmlFor="p-email">Email<input id="p-email" type="email" value={email} readOnly /></label>
        <label className="f" htmlFor="p-tz">Zona waktu
          <select id="p-tz" name="timezone" defaultValue={settings.timezone}>
            <option value="Asia/Jakarta">WIB (UTC+7)</option><option value="Asia/Makassar">WITA (UTC+8)</option><option value="Asia/Jayapura">WIT (UTC+9)</option>
          </select>
        </label>
      </div>
      <div className="card">
        <h3>Notifikasi</h3>
        {flags.map(([k, label]) => (
          <label className="chk" key={k} htmlFor={`n-${k}`}><input id={`n-${k}`} type="checkbox" name={k} defaultChecked={settings[k] as boolean} /><span>{label}</span></label>
        ))}
        <div className="row">
          <SubmitButton>Simpan</SubmitButton>
          {state.ok ? <span className="small pos" role="status">Tersimpan</span> : null}
          {state.error && <span className="err" role="alert">{state.error}</span>}
        </div>
      </div>
    </form>
  );
}

export function MarkReadButton() {
  const [pending, start] = useTransition();
  return <button className="btn sm ghost" disabled={pending} onClick={() => start(() => markAllRead())}>Tandai semua dibaca</button>;
}

export function AdminMembershipForm({ cohorts }: { cohorts: { id: string; name: string }[] }) {
  const [state, action] = useActionState<FormState, FormData>(adminSetMembership, {});
  return (
    <form action={action} className="card">
      <h3>Admin: atur paket member</h3>
      <p className="small mute">Dipakai sebelum pembayaran otomatis tersambung. Member harus sudah mendaftar.</p>
      <div className="grid g2">
        <label className="f" htmlFor="a-email">Email member<input id="a-email" name="email" type="email" required /></label>
        <label className="f" htmlFor="a-tier">Tier<select id="a-tier" name="tier" defaultValue="academy">{Object.entries(TIERS).map(([k, t]) => <option key={k} value={k}>{t.name}</option>)}</select></label>
        <label className="f" htmlFor="a-role">Peran<select id="a-role" name="role" defaultValue=""><option value="">Tidak diubah</option><option value="member">Member</option><option value="mentor">Mentor</option><option value="admin">Admin</option></select></label>
        <label className="f" htmlFor="a-cohort">Batch<select id="a-cohort" name="cohort_id" defaultValue=""><option value="">Tidak diubah</option>{cohorts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label className="f" htmlFor="a-end">Berlaku sampai (kosongkan jika tanpa batas)<input id="a-end" name="period_end" type="date" /></label>
      </div>
      <div className="row">
        <SubmitButton>Simpan paket</SubmitButton>
        {state.ok ? <span className="small pos" role="status">Paket diperbarui</span> : null}
        {state.error && <span className="err" role="alert">{state.error}</span>}
      </div>
    </form>
  );
}
