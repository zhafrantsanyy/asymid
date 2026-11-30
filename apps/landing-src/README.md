# ASYM landing page: versi produksi

Folder `apps/landing/` adalah situs statis siap deploy. Tidak perlu build step di hosting: unggah isi foldernya apa adanya.

## Isi `apps/landing/`

| File | Fungsi |
|---|---|
| `index.html` | Halaman utama (logo Fulcrum A, animasi scroll, form waitlist) |
| `assets/vendor/` | GSAP 3.12.5, ScrollTrigger, Lenis 1.1.13 (disimpan lokal, tidak bergantung CDN) |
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

`build/source.html` adalah isi halaman dari Artifact landing page. `build.py` mengubahnya jadi versi produksi: memasang lockup logo resmi dari `asym/logo/`, memindahkan library ke `assets/vendor/`, menyambungkan form ke Supabase, dan menambah meta SEO/OG. Ubah `source.html` (atau ambil versi terbaru dari Artifact), lalu jalankan `python3 build.py` lagi.

`build/og-source.html` adalah sumber `og.png` (dirender dengan Playwright, ukuran 1200×630).
