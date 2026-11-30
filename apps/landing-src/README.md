# ASYM landing page: versi produksi

Folder `apps/landing/` adalah situs statis siap deploy. Tidak perlu build step di hosting: unggah isi foldernya apa adanya.

## Isi `apps/landing/`

| File | Fungsi |
|---|---|
| `index.html` | Halaman utama (logo Fulcrum A, animasi scroll, form waitlist) |
| `assets/vendor/` | GSAP 3.12.5, ScrollTrigger, Lenis 1.1.13 (disimpan lokal, tidak bergantung CDN) |
| `favicon.svg`, `favicon-32.png`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png` | Ikon browser dan home screen |
| `og.png` | Gambar preview saat link dibagikan (1200×630) |
| `site.webmanifest`, `robots.txt`, `.nojekyll` | Metadata situs; `.nojekyll` untuk GitHub Pages |

## Form waitlist

Form mengirim data langsung ke Supabase project `asym-platform`, tabel `public.waitlist`.

- Pengunjung hanya bisa **menambah** baris. Tidak ada yang bisa membaca daftar lewat API publik.
- Kunci di `index.html` adalah *publishable key* yang memang dibuat untuk dipakai di browser. Aman karena aksesnya dibatasi oleh RLS.
- Email yang sama tidak bisa daftar dua kali; pengunjung melihat pesan "Email ini sudah ada di waitlist."
- Field yang tersimpan: nama, email, level pengalaman, persetujuan disclaimer, sumber (`utm_source` atau `landing-web`), referrer, waktu daftar.

**Melihat pendaftar:** Supabase Dashboard → project `asym-platform` → Table Editor → `waitlist`. Bisa diekspor ke CSV dari sana.

## Deploy

Pilih salah satu:

- **GitHub Pages:** isi repo = isi folder `apps/landing/`. Settings → Pages → Deploy from branch `main`, folder `/ (root)`.
- **Netlify Drop:** buka app.netlify.com/drop, seret folder `apps/landing/`.
- **Vercel / Cloudflare Pages:** buat project baru, framework "Other", tanpa build command, output directory = root.

Setelah punya domain final, build ulang dengan URL-nya supaya `og:image`, `canonical`, dan `sitemap.xml` memakai alamat absolut:

```bash
cd apps/landing-src
SITE_URL=https://domainmu.com python3 build.py
```

## Mengubah halaman

`build/source.html` adalah isi halaman dari Artifact landing page. `build.py` mengubahnya jadi versi produksi: memasang lockup logo resmi dari `asym/logo/`, memindahkan library ke `assets/vendor/`, menyambungkan form ke Supabase, dan menambah meta SEO/OG. Ubah `source.html` (atau ambil versi terbaru dari Artifact), lalu jalankan `python3 build.py` lagi.

`build/og-source.html` adalah sumber `og.png` (dirender dengan Playwright, ukuran 1200×630).
