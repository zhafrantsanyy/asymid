# ASYM Platform

Dashboard member ASYM: Academy (LMS), Lab, Circle, Jadwal, Tugas, Sertifikat, dan setup ASYM Agent.

- **Frontend:** Next.js 15 (App Router) + React 19, TypeScript. Tanpa UI library; semua warna, font, radius ada sebagai CSS variable di `src/app/globals.css` (`:root`), jadi gampang di-restyle saat design system final.
- **Backend:** Supabase project `asymid` (ref `movhrdkdpdxrqhhcdjen`, region Singapore). Auth, Postgres, Row Level Security.
- **Bahasa UI:** Indonesia. Zona waktu tampilan: WIB.

---

## 1. Jalankan di komputer

Butuh Node.js 20 atau lebih baru.

```bash
npm install
cp .env.example .env.local     # isi publishable key dari Supabase > Settings > API Keys
npm run dev                    # http://localhost:3000
```

Cek sebelum deploy:

```bash
npm run typecheck
npm run build
```

### Environment variables

| Nama | Isi | Wajib |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://movhrdkdpdxrqhhcdjen.supabase.co` | ya |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…` (aman untuk browser, dilindungi RLS) | ya |
| `NEXT_PUBLIC_SITE_URL` | URL publik app, mis. `https://app.asym.id` | ya di production |
| `NEXT_PUBLIC_UPGRADE_URL` | Link halaman bayar/checkout. Kosong = tombol Upgrade diganti teks "Hubungi tim ASYM". App menambahkan `?paket=circle\|academy\|private`. | tidak |

Jangan pernah menaruh **secret key / service role key** di app ini. Semua akses data lewat publishable key + RLS.

---

## 2. Database

Semua skema ada di `supabase/migrations/` dan **sudah diterapkan** ke project `asymid`. Urutannya:

| File | Isi |
|---|---|
| `…140000_core_schema` | Tabel member, konten, belajar, komunitas, agent, notifikasi |
| `…140100_access_helpers_and_triggers` | Fungsi akses (schema `private`), trigger profil baru, badge level, notifikasi nilai, batas tier Agent |
| `…140200_rpc_functions` | RPC: dashboard, kuis, sertifikat, lifecycle Agent, penilaian, admin |
| `…140300_rls_and_grants` | RLS semua tabel + grant per kolom (member tidak bisa ubah tier, nilai, status Agent) |
| `…140400_seed_lp_mastery` | Kurikulum LP Mastery (5 level, 27 materi, 4 kuis), Batch 01, jadwal, channel Circle, pool Agent |
| `…140500_fix_dashboard_gate_progress` | Progres syarat Agent dihitung sampai level L3 |
| `…140600_profile_relations` | Relasi ke `profiles` supaya nama penulis bisa ditampilkan |
| `…20261130120000_agent_foundation` | Agent v1 di Solana: wallet Solana, preset Santai/Seimbang/Aktif, kolom brankas & keeper, jaringan dikunci devnet, pool Meteora DLMM SOL/USDC, langganan Agent (`agent_plans`, `agent_subscriptions`), go-live butuh langganan aktif. **Belum diterapkan** ke project Supabase. |

Untuk project Supabase baru (mis. staging): jalankan file-file ini berurutan di SQL Editor, atau `supabase db push` dengan Supabase CLI.

Generate tipe TypeScript dari skema (opsional): `npm run db:types`.

### Aturan akses yang sudah dijaga di database

- **Tier efektif** = `memberships.tier`, kembali ke `free` kalau `period_end` sudah lewat.
- **Materi:** 2 materi pertama L0 gratis (preview). Sisanya butuh tier ≥ Academy. Mentor/admin bisa lihat semua.
- **Kunci jawaban kuis** ada di `private.quiz_keys`, tidak bisa dibaca lewat API. Penilaian lewat RPC `submit_quiz` (maks 3 percobaan per 24 jam per kuis).
- **Badge level** terbit otomatis saat semua materi satu level selesai. Sertifikat program diterbitkan staff lewat `issue_program_certificate`.
- **Circle:** channel punya tier minimum, bisa khusus cohort, atau khusus pengguna Agent. Channel pengumuman hanya staff yang bisa posting.
- **ASYM Agent:**
  - Syarat: tier Academy/Private **dan** lulus Ujian L3 (nilai ≥ 80).
  - Batas: Academy 1 posisi / maks $5.000; Private 5 posisi / maks $50.000 (dijaga trigger).
  - Status hanya bisa berubah lewat RPC: `draft → simulating → live → stopped`.
  - Simulasi wajib minimal 7 hari sebelum live. Wajib setuju disclosure versi `v1-2026-11` dan memberi izin wallet terbatas.
  - Kill switch selalu bisa dipakai pemilik atau staff, dan selalu mengirim notifikasi.

Sudah diuji dengan 42 skenario (anon, free, circle, academy, private, mentor): semua lolos.

---

## 3. Deploy (Cloudflare Workers)

App ini jalan di Cloudflare Workers lewat adapter [OpenNext](https://opennext.js.org/cloudflare). Cloudflare Pages biasa hanya untuk situs statis; app Next.js dengan login dan server actions dipasang sebagai Worker (menu yang sama: **Workers & Pages**). Konfigurasinya sudah ada di repo: `wrangler.jsonc` dan `open-next.config.ts`.

**Sekali saja, di dashboard Cloudflare:**

1. **Workers & Pages → Create → Import a repository** → hubungkan GitHub → pilih repo `asymid`.
2. Isi:
   - Project name: `asym-platform` (harus sama dengan `name` di `wrangler.jsonc`)
   - Root directory (Advanced): `apps/platform`
   - Build command: `npx opennextjs-cloudflare build`
   - Deploy command: `npx opennextjs-cloudflare deploy`
   - Non-production branch deploy command: `npx opennextjs-cloudflare upload`
3. **Deploy.** URL sekarang: `https://asym-platform.zhafrantsanyy.workers.dev`.
4. Masukkan URL itu ke Supabase (bagian 4), lalu isi `NEXT_PUBLIC_SITE_URL` di `wrangler.jsonc`.
5. Domain sendiri (mis. `app.asym.id`): Worker → **Settings → Domains & Routes → Add → Custom domain**. Domain harus sudah memakai DNS Cloudflare.

Setelah itu, setiap merge ke `main` otomatis ter-deploy. Branch lain dapat URL preview.

**Konfigurasi:** nilai publik (URL Supabase, publishable key, site URL, upgrade URL) ada di `vars` pada `wrangler.jsonc` dan dibaca saat request. Ubah di file itu lalu merge, atau di dashboard Worker → Settings → Variables (perubahan dashboard tertimpa oleh deploy berikutnya). **Secret** (kalau nanti ada, mis. kunci webhook pembayaran) jangan ditulis di file: pakai `npx wrangler secret put NAMA` atau Settings → Variables → Secret.

**Plan:** Workers Free cukup untuk uji coba (100rb request/hari, batas CPU 10 ms per request). Untuk member berbayar pakai **Workers Paid** (USD 5/bulan): batas CPU jauh lebih longgar, jadi halaman tidak gagal saat ramai. Ukuran bundle saat ini sekitar 1,3 MB (gzip), di bawah batas 3 MB plan Free.

**Coba versi Cloudflare di komputer sendiri** (runtime yang sama dengan production):

```bash
npm run preview      # build OpenNext + jalankan di http://localhost:8787
```

Untuk mengganti variabel saat preview lokal, buat file `.dev.vars` (tidak ikut di-commit).

**Deploy manual dari komputer** (tanpa Git): `npx wrangler login` lalu `npm run deploy`.

Hosting lain tetap bisa: Vercel (Root Directory `apps/platform`, isi env dari tabel di atas) atau Node (`npm run build && npm start`).

---

## 4. Setting Supabase yang harus diisi manual

Dashboard Supabase → project `asymid`:

**Authentication → URL Configuration**
- Site URL: `https://app.asym.id` (domain production kamu)
- Redirect URLs, tambahkan:
  - `https://app.asym.id/auth/callback`
  - `https://app.asym.id/auth/confirm`
  - `http://localhost:3000/**` (untuk development)
  - `https://asym-platform.zhafrantsanyy.workers.dev/**` (URL Worker sebelum pakai domain sendiri)
  - `http://localhost:8787/**` (preview Cloudflare lokal)
  - `https://*-asym-platform.zhafrantsanyy.workers.dev/**` (kalau URL preview branch juga perlu bisa login)

**Authentication → Emails → SMTP Settings**
Email bawaan Supabase hanya untuk testing (kuotanya sangat kecil per jam). Sebelum launch, pasang SMTP sendiri (Resend, Postmark, Brevo, atau SES) dengan domain pengirim `asym.id` yang sudah diverifikasi (SPF/DKIM).

**Authentication → Emails → Templates** (disarankan)
Supaya magic link tetap jalan walau dibuka di browser/HP lain, ganti link di template **Magic Link** dan **Confirm signup** jadi:

```html
<a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/beranda">Masuk ke ASYM</a>
```

Ubah juga teks email ke Bahasa Indonesia.

**Authentication → Providers / Security**
- Nyalakan **Leaked password protection** (butuh plan Pro). Di plan Free, pertimbangkan login hanya lewat magic link.
- Minimum password: 10 karakter.
- Rate limit email: sesuaikan setelah SMTP terpasang.

**Plan & backup**
Project ada di plan Free: database di-pause setelah 7 hari tanpa aktivitas dan tidak ada backup harian. Sebelum member berbayar masuk, naikkan ke **Pro** (backup harian, tidak di-pause).

---

## 5. Setelah deploy

### Jadikan diri sendiri admin
Login sekali di app (supaya akunnya terbentuk), lalu di SQL Editor:

```sql
update public.memberships
   set role = 'admin', tier = 'private', period_end = null
 where user_id = (select id from auth.users where email = 'EMAIL_KAMU');
```

Setelah itu, member lain bisa diatur dari **Akun → Admin: atur paket member** (hanya tampil untuk admin): tier, peran (member/mentor/admin), cohort, dan masa berlaku.

### Isi konten materi
Setiap materi sudah punya baris kosong di `lesson_content`. Isi lewat Table Editor atau SQL:

```sql
update public.lesson_content c
   set video_url = 'https://vimeo.com/123456789',
       body_md   = 'Ringkasan materi…',
       resources = '[{"label":"Lembar kerja","url":"https://…"}]'
  from public.lessons l
 where l.id = c.lesson_id and l.title = 'Judul materi';
```

- `video_url`: YouTube atau Vimeo otomatis jadi embed. Link lain dipakai apa adanya sebagai iframe.
- Untuk materi berbayar, pakai **Vimeo dengan domain privacy** (hanya bisa diputar di domain ASYM) atau Bunny Stream / Mux. Video YouTube unlisted bisa disebar siapa saja yang punya link-nya.
- `body_md` saat ini tampil sebagai teks biasa (baris baru dipertahankan).

### Lainnya
- **Jadwal:** isi `events.join_url` (Zoom/Meet) dan `events.recording_url` setelah sesi.
- **Pool Agent:** isi `agent_pools.pool_address` dengan alamat pool Uniswap v3 yang benar.
- **Cohort baru:** tambah baris di `cohorts`, lalu set cohort member dari halaman admin.

---

## 6. Checklist kesiapan

Sudah siap:
- [x] Skema, RLS, dan grant per kolom; 42/42 tes akses lolos
- [x] Login magic link + password, logout, proteksi semua halaman member
- [x] Academy: level, materi, video embed, tandai selesai, kuis dinilai server, badge otomatis
- [x] Tugas: kumpulkan, antrean penilaian mentor, notifikasi nilai
- [x] Circle: channel per tier/cohort/Agent, posting, hapus, laporkan (post tersemat tampil di atas)
- [x] Lab: kalkulator IL, simulator range, range copilot
- [x] Agent: wizard 6 langkah, izin wallet (tanda tangan), disclosure, simulasi 7 hari, kill switch, log
- [x] Sertifikat + halaman verifikasi publik `/verifikasi/<kode>`
- [x] Akun: profil, notifikasi, paket, panel admin member
- [x] Header keamanan, `noindex`, halaman error dan 404

Harus diisi sebelum launch:
- [ ] Hubungkan repo di Cloudflare + domain (bagian 3)
- [ ] Site URL, redirect URL, SMTP, template email (bagian 4)
- [ ] Upgrade Supabase ke Pro dan Cloudflare ke Workers Paid
- [ ] Akun admin pertama
- [ ] Video, ringkasan, dan resource tiap materi
- [ ] Link Zoom/rekaman jadwal, alamat pool Agent
- [ ] `NEXT_PUBLIC_UPGRADE_URL` ke halaman bayar
- [ ] Halaman Syarat & Ketentuan, Kebijakan Privasi, dan disclosure risiko lengkap (review legal)

Belum dibangun (tahap berikutnya):
- [ ] **Pembayaran otomatis.** Webhook dari payment gateway (Midtrans/Xendit) yang meng-update `memberships` (tier, `period_end`, `source`). Webhook harus berjalan di server dengan service role key, terpisah dari app ini (mis. Supabase Edge Function).
- [ ] **Mesin ASYM Agent.** Saat ini Agent menyimpan konfigurasi, izin, dan status; belum ada eksekusi. Perlu worker off-chain yang: membaca agent berstatus `simulating`/`live`, menulis `agent_snapshots` dan `agent_events`, mengeksekusi rebalance lewat session key/permission terbatas (ERC-7715 atau Safe module), dan benar-benar menarik likuiditas saat kill switch. Saat ini izin wallet berupa tanda tangan persetujuan (`personal_sign`), belum izin on-chain.
- [ ] Upload file tugas (Supabase Storage). Saat ini tugas berupa teks + link.
- [ ] Notifikasi email/WhatsApp (pengaturan notifikasi sudah tersimpan, pengirimnya belum ada).
- [ ] Render Markdown untuk `body_md`.
- [ ] Balasan (thread) di Circle. Kolom `posts.parent_id` sudah ada, UI-nya belum.

---

## 7. Catatan advisor Supabase

Peringatan yang muncul dan memang disengaja:
- `verify_certificate` bisa dipanggil tanpa login: memang untuk halaman verifikasi publik, hanya mengembalikan nama, kursus, dan tanggal.
- Fungsi `SECURITY DEFINER` bisa dipanggil user login: semuanya mengecek `auth.uid()`, kepemilikan, atau peran staff/admin di dalam fungsi.
- `private.quiz_keys` RLS tanpa policy: memang tidak boleh diakses lewat API sama sekali.
- "Unused index": wajar karena data masih kosong.

---

## Struktur folder

```
src/
  app/
    masuk/            login (magic link / password)
    auth/             callback, confirm, keluar
    verifikasi/       cek sertifikat publik
    (app)/            semua halaman member (butuh login)
      beranda/ academy/ jadwal/ tugas/ sertifikat/ lab/ circle/ agent/ akun/
  components/         Sidebar, ikon, komponen kecil
  lib/                supabase client, tier, format tanggal/angka
supabase/migrations/  skema database
```

Bukan nasihat keuangan. ASYM Agent tidak pernah memegang dana member.
