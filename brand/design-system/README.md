# ASYM

**Small Input. Exponential Potential.**
Memanfaatkan asymmetric opportunities melalui teknologi.

ASYM adalah platform edukasi dan tools untuk investor ritel Indonesia: kelas eksklusif Liquidity Providing (ASYM Academy · LP Mastery), tools AI (ASYM Lab), komunitas (ASYM Circle), dan bot LP otomatis yang non-custodial (ASYM Agent). Design system ini adalah satu sumber untuk semua tampilan ASYM: website, dashboard member, slide kelas, konten sosial, dan produk.

## Prinsip

1. **Gelap dan tenang, satu aksen.** Tampilan default adalah tema Dark (Ink). Warna `accent` hanya untuk satu hal terpenting per tampilan: satu tombol, satu angka, satu garis. Lebih dari sekitar 5% layar, aksennya kehilangan kekuatan.
2. **Rugi sama terlihatnya dengan untung.** Setiap angka hasil punya sumber dan tanggal. Rugi memakai `risk` plus tanda minus atau label, tidak pernah warna saja. Simulasi selalu diberi label "Simulasi".
3. **Satu sudut: 21°.** Sudut tuas di logo (`brand-angle`) adalah satu-satunya diagonal di sistem. Selalu naik ke kanan.
4. **Mentor yang praktik, bukan penjual mimpi.** Bahasanya tegas, jujur, dan berbasis data.

## Logo: Fulcrum A

Huruf A yang palang tengahnya adalah tuas, dimiringkan 21° dan menembus kaki kanan. Sisi kiri pendek adalah input, sisi kanan panjang adalah potensi.

- Kanvas 100 unit. Kaki A: garis 11 unit, warna `fg` (Paper di gelap, Ink di terang). Palang: garis 10 unit, warna `accent`, dari (18, 72) ke (92, 43,6).
- Di 32 px ke bawah pakai versi tebal (kaki 14, palang 13).
- Ruang aman minimal 3× tebal kaki di keempat sisi. Lockup horizontal minimal lebar 96 px.
- Lime hanya di latar gelap, Olive di latar terang. Versi satu warna: semua `paper` atau semua `ink`. Di atas `lime`: semua `ink`.
- Jangan: meratakan palang, memotong palang di dalam A, membalik logo, mengganti warna atau memberi gradien, bayangan, atau glow.
- Tulisan nama selalu **ASYM**, kapital semua. Nama produk ditulis setelah wordmark dalam Space Grotesk Regular warna `fg-muted`: ASYM Academy, ASYM Lab, ASYM Circle, ASYM Agent.

File resmi (SVG, wordmark sudah di-outline) ada di `brand/logo/` di repo ini: simbol dark/light/small/mono/on-lime, lockup horizontal dan bertumpuk, wordmark, ikon aplikasi, dan favicon. Komponen **Logo** di sistem ini menampilkan semuanya.

## Warna

| Token | Dark | Light | Untuk |
| --- | --- | --- | --- |
| `bg` | #0D1014 | #F2F0E9 | Latar halaman (±60%) |
| `surface` | #161B22 | #FBFAF5 | Kartu, panel, input |
| `fg` | #F2F0E9 | #0D1014 | Teks utama |
| `fg-muted` | #A8B0BA | #4A525C | Teks sekunder, sumber data |
| `accent` | Lime #C8F04A | Olive #4D6B00 | Satu hal terpenting (±5%) |
| `risk` | #FF7A66 | #A8321E | Rugi, IL, peringatan |

Pasangan yang dilarang: Lime di atas Paper (1,1:1). Teks selalu ≥4,5:1 di kedua tema.

## Tipografi

- **Space Grotesk** (`display`): judul, angka besar, wordmark. Bold 700 untuk judul, SemiBold 600 untuk subjudul dan label.
- **Inter** (`body`): paragraf dan UI. Regular 400, SemiBold 600 untuk penekanan.
- **JetBrains Mono** (`mono`): APR, harga range, alamat wallet, tabel angka.

Semua gratis di Google Fonts. Judul pakai sentence case. Huruf kapital semua hanya untuk `label`. Format angka Indonesia: koma desimal (38,2%), titik ribuan (Rp 7.500.000).

## Ruang, sudut, bentuk

Skala spasi 4 · 8 · 12 · 16 · 24 · 32 · 48 · 80. Kartu web `radius-md` (16 px), kartu slide `radius-lg` (24 px), tombol dan badge `radius-pill`. Border 1 px `line`, tanpa bayangan kecuali menu melayang (`shadow-pop`).

## Ikon dan gambar

Ikon garis 2 px, ujung bulat, grid 24 px (set gratis Lucide atau Tabler cocok). Tidak ada emoji sebagai ikon. Foto: layar dashboard asli, tangan di laptop, mentor mengajar, screenshot on-chain dengan alamat disensor. Hindari tumpukan uang, mobil mewah, roket, koin emas 3D, atau grafik hijau tanpa sumber.

## Suara dan bahasa

| ASYM bilang | ASYM tidak pernah bilang |
| --- | --- |
| "Pahami risikonya dulu, baru masuk." | "Pasti cuan, tanpa risiko." |
| "Ini simulasi, bukan janji hasil." | "Passive income 10% per bulan." |
| "Bangun sistemmu sendiri." | "Ikuti sinyal saya." |
| "Ini posisi saya, untung dan ruginya." | "Screenshot profit saja." |

Kalimat pendek, kata kerja di depan, bahasa Indonesia sehari-hari. Istilah teknis (liquidity, range, impermanent loss) boleh tetap dalam bahasa Inggris, dijelaskan saat pertama muncul.

## Bahasa kepatuhan

ASYM adalah edukasi, bukan nasihat keuangan atau penawaran investasi. Setiap materi yang menampilkan angka hasil memakai komponen **RiskNotice**. ASYM Agent selalu dijelaskan sebagai non-custodial: dana tetap di wallet pengguna, izin terbatas dan bisa dicabut, ada tombol berhenti darurat.

## Komponen

Komponen di sistem ini berupa kelas CSS (`components/bundle.css`, awalan `asym-`) yang memakai token. Pakai bersama `tokens.css`:

- **Button**: `asym-btn` + `asym-btn--primary` / `--secondary` / `--ghost`, ukuran `--sm`.
- **Badge**: `asym-badge` + `--accent` / `--risk` / `--sim`.
- **Card**: `asym-card`, opsional `asym-card__eyebrow`.
- **StatTile**: angka kunci dengan label dan sumber.
- **Input**: `asym-field` dengan label dan helper.
- **RangeBar**: status range concentrated liquidity.
- **PositionRow**: satu baris posisi LP.
- **RiskNotice**: kotak disclaimer wajib.
- **Logo**: lockup dan simbol dalam semua varian.
