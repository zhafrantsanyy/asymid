# ASYM landing page: versi produksi

Folder `apps/landing/` adalah situs statis siap deploy. Tidak perlu build step di hosting: unggah isi foldernya apa adanya.

## Isi `apps/landing/`

| File | Fungsi |
|---|---|
| `index.html` | Halaman utama: tema kertas (light), grafik beranotasi dengan contoh alert bot, kamus trader + kalkulator IL, alur pendampingan 14 hari, ASYM Bot, perbandingan, form waitlist. Tanpa library JavaScript eksternal. |
| `favicon.svg`, `favicon-32.png`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png` | Ikon browser dan home screen |
| `og.png` | Gambar preview saat link dibagikan (1200×630) |
| `site.webmanifest`, `robots.txt`, `sitemap.xml` | Metadata situs |
| `wrangler.jsonc`, `_headers`, `.assetsignore` | Konfigurasi Cloudflare: nama Worker, header keamanan dan cache, file yang tidak ikut dipublikasikan |

## Form waitlist

Form mengirim data langsung ke Supabase project `movhrdkdpdxrqhhcdjen`, tabel `public.waitlist` (migrasi: `apps/platform/supabase/migrations/20261130190000_waitlist.sql`).

- Pengunjung hanya bisa **menambah** baris. Tidak ada yang bisa membaca daftar lewat API publik.
- Kunci di `index.html` adalah *publishable key* yang memang dibuat untuk dipakai di browser. Aman karena aksesnya dibatasi oleh RLS.
- Email yang sama tidak bisa daftar dua kali; pengunjung melihat pesan "Email ini sudah ada di waitlist."
- Field yang tersimpan: nama, email, level pengalaman, persetujuan disclaimer, sumber (`utm_source` atau `landing-web`), referrer, waktu daftar.

**Melihat pendaftar:** Supabase Dashboard → project `movhrdkdpdxrqhhcdjen` → Table Editor → `waitlist`. Bisa diekspor ke CSV dari sana.

## Deploy (Cloudflare)

Landing page jalan sebagai Worker statis `asym-landing` (Workers Static Assets, tanpa skrip Worker), sama seperti platform yang juga di-deploy lewat Workers Builds.

Setup sekali di dashboard Cloudflare: **Workers & Pages → Create application → Import a repository** → pilih `zhafrantsanyy/asymid`, lalu:

| Isian | Nilai |
|---|---|
| Project name | `asym-landing` (harus sama dengan `name` di `wrangler.jsonc`) |
| Root directory | `apps/landing` |
| Build command | kosongkan |
| Deploy command | `npx wrangler deploy` |

Hasilnya live di `https://asym-landing.zhafrantsanyy.workers.dev`. Setelah itu setiap push ke `main` otomatis ter-deploy. Supaya perubahan di `apps/platform` tidak ikut memicu build landing (dan sebaliknya), isi **Build watch paths** dengan `apps/landing/*`.

Kalau nanti pakai domain sendiri, build ulang dengan URL-nya supaya `og:image`, `canonical`, dan `sitemap.xml` memakai alamat itu:

```bash
cd apps/landing-src
SITE_URL=https://domainmu.com python3 build.py
```

## Mengubah halaman

Semua isi dan gaya ada di `apps/landing-src/page.html`. Token seperti `{{LOCKUP_LIGHT}}`, `{{SUPA_URL}}`, dan `{{OG_IMAGE}}` diisi oleh `build.py`, yang menulis hasilnya ke `apps/landing/`:

```bash
cd apps/landing-src
python3 build.py   # SITE_URL default: https://asym-landing.zhafrantsanyy.workers.dev
```

Arah desain (Desember 2026): latar kertas, skala huruf sedang (judul maksimal 52 px), dan bahasa trader saham. Isi mengikuti positioning 3 Desember 2026 (dokumen "ASYM Offer v1"): pendampingan sampai posisi LP pertama jalan dalam 14 hari, lalu dijaga ASYM Bot di Solana/Meteora DLMM. Hindari kata "bandar", "advokasi", "profit pasti", dan "pasif income"; harga belum ditampilkan sampai dikonfirmasi. Lime hanya dipakai di bagian gelap; di atas kertas aksennya Olive. Catatan tangan memakai font Caveat dan hanya untuk anotasi kecil.

`og-source.html` adalah sumber `og.png` (1200×630, dirender dengan Playwright).
