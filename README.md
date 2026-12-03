# ASYM

**Small Input. Exponential Potential.**
Memanfaatkan asymmetric opportunities melalui teknologi.

Monorepo untuk semua kerja ASYM: platform member, landing page, identitas brand, dan materi kelas.

## Isi repo

| Folder | Isi |
|---|---|
| [`apps/platform`](apps/platform) | Platform member (Next.js + Supabase): Academy, Lab, Circle, Agent, tugas, jadwal, sertifikat. Migrasi database ada di `apps/platform/supabase/migrations`. |
| [`packages/agent`](packages/agent) | Mesin ASYM Agent (bot LP sederhana di Solana / Meteora DLMM, non-custodial). Fase simulasi/devnet. Arsitektur: [`docs/agent/ARSITEKTUR.md`](docs/agent/ARSITEKTUR.md). |
| [`programs/asym-vault`](programs/asym-vault) | Program Solana (Anchor): brankas per member. Keeper Agent hanya bisa memanggil instruksi Meteora DLMM yang di-whitelist, tanpa transfer. |
| [`apps/landing`](apps/landing) | Landing page statis, di-deploy ke Cloudflare (Workers Static Assets, Worker `asym-landing`), dengan form waitlist ke Supabase. |
| [`apps/landing-src`](apps/landing-src) | Sumber dan skrip build landing page (`build.py`). Hasil build ditulis ke `apps/landing`. |
| [`brand/logo`](brand/logo) | File SVG resmi logo Fulcrum A: simbol, lockup, wordmark, ikon aplikasi, favicon. |
| [`brand/design-system`](brand/design-system) | Design system: `tokens.json`, brand book (`README.md`), dan komponen `asym-*` (`components/bundle.css`). |
| [`brand/guideline`](brand/guideline) | Brand guideline (halaman HTML). |
| [`brand/logo-system`](brand/logo-system) | Halaman sistem logo (HTML). |
| [`docs/pitch-deck`](docs/pitch-deck) | Pitch deck ASYM: satu file HTML per slide + `deck.css`. |
| [`docs/curriculum`](docs/curriculum) | Kurikulum LP Mastery: PDF, silabus HTML, dan deck kurikulum teknis. |

## Menjalankan

**Platform**

```bash
cd apps/platform
cp .env.example .env.local   # isi kunci Supabase
npm install
npm run dev
```

Detail setup Supabase dan deploy ada di [`apps/platform/README.md`](apps/platform/README.md).

**Landing page**

Folder `apps/landing` sudah jadi dan di-deploy apa adanya oleh Cloudflare Workers Builds (Root directory `apps/landing`, tanpa build command, deploy `npx wrangler deploy`). Setiap push ke `main` yang mengubah folder itu otomatis ter-deploy. Untuk build ulang dari sumbernya:

```bash
cd apps/landing-src
SITE_URL=https://asym-landing.zhafrantsanyy.workers.dev python3 build.py
```

Ganti `SITE_URL` dengan domain final kalau sudah ada (dipakai untuk `og:image`, `canonical`, dan `sitemap.xml`).

## Catatan

- Jangan commit `.env` atau kunci rahasia. Kunci Supabase di landing page adalah *publishable key* yang memang untuk browser, dibatasi RLS.
- ASYM adalah edukasi, bukan nasihat keuangan.
