# ASYM Agent: arsitektur v1 (Solana / Meteora DLMM)

ASYM Agent adalah bot LP sederhana untuk orang yang terbiasa dengan saham, bukan untuk pemburu alpha.
Member memilih satu dari tiga gaya, menaruh modal di brankas miliknya sendiri, lalu Agent menjaga posisinya:
memindahkan range saat harga lari, memasukkan fee kembali ke posisi, dan menarik semua kalau rugi melewati batas.

Status: **simulasi dan devnet saja.** Mainnet ditolak di kode TypeScript, di program Rust (lewat whitelist pool),
dan di database (`network` hanya boleh `solana-devnet`).

## Prinsip yang tidak bisa ditawar

1. **Non-custodial.** Dana dan posisi LP ada di brankas milik member. ASYM tidak pernah memegang kunci yang bisa
   memindahkan dana keluar.
2. **Izin sempit.** Agent hanya bisa memanggil instruksi Meteora DLMM tertentu, di pool yang member setujui.
   Tidak ada instruksi transfer sama sekali.
3. **Bisa dicabut kapan saja.** Member mencabut keeper dengan satu transaksi, dan izin punya tanggal kedaluwarsa.
4. **Langganan, bukan bagi hasil.** Skema database sengaja tidak punya kolom untuk menghitung fee dari profit.

## Gambaran besar

```
 Member (Phantom/Solflare)
   │  init_vault, deposit, withdraw_token, revoke_keeper
   ▼
 ┌──────────────────────────────┐     keeper_dlmm(data)      ┌───────────────────────┐
 │ asym-vault (program Anchor)  │ ◀───────────────────────── │ ASYM Agent (keeper)   │
 │ PDA ["vault", member]        │                            │ packages/agent        │
 │  - pemilik token account     │  CPI, ditandatangani PDA   │ monitor → decide →    │
 │  - pemilik posisi DLMM       │ ─────────────────────────▶ │ plan → cek izin →     │
 └──────────────────────────────┘     Meteora DLMM            │ kirim → catat         │
                                                              └──────────┬────────────┘
                                                                         │ event & snapshot
                                                                         ▼
                                                           Supabase (agent_events, agent_snapshots)
                                                                         │
                                                       app ASYM + notifikasi WA/Telegram (Rupiah)
```

## Brankas: `programs/asym-vault`

Kenapa program sendiri? Di Solana, posisi DLMM punya satu `owner`. Kalau owner-nya wallet member, Agent butuh
tanda tangan member di setiap transaksi (bukan otomatis). Kalau owner-nya kunci Agent, itu custodial.
Jalan tengahnya: owner = PDA brankas milik member, dan program brankas yang menentukan apa yang boleh dilakukan.

| Instruksi | Siapa | Fungsi |
|---|---|---|
| `init_vault(keeper, expires_at, pairs)` | member | Buat brankas, tunjuk keeper, tentukan pool yang boleh (maks 4) |
| `set_keeper`, `set_pairs` | member | Ganti keeper / masa berlaku / whitelist pool |
| `revoke_keeper` | member | Matikan keeper seketika |
| `withdraw_token(amount)` | member | Tarik token dari brankas, **hanya** ke token account milik member |
| `keeper_dlmm(data)` | keeper | Minta brankas memanggil satu instruksi DLMM yang di-whitelist |

Aturan yang diperiksa `keeper_dlmm` sebelum CPI (semua yang tidak diizinkan, ditolak):

- penanda tangan = keeper, izin belum dicabut, belum kedaluwarsa;
- program tujuan = Meteora DLMM `LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo`;
- instruksi ada di daftar: `initialize_position2`, `add_liquidity_by_strategy2`, `remove_liquidity_by_range2`,
  `claim_fee2`, `close_position2`, `swap2`, `rebalance_liquidity` (dicocokkan lewat 8 byte discriminator);
- otoritas/owner di instruksi = brankas; **posisi yang disentuh dimiliki brankas** (mencegah trik "posisi
  milik penyerang dengan brankas sebagai operator");
- pool (`lb_pair`) ada di whitelist brankas;
- token yang keluar-masuk hanya dari/ke token account milik brankas;
- rent dibayar keeper (bukan dana member), dan dikembalikan ke brankas atau member;
- swap wajib punya `min_amount_out > 0` dan tanpa host fee ke pihak lain.

`packages/agent/src/vault/policy.ts` adalah cermin off-chain dari aturan yang sama. Agent memeriksa rencananya
sendiri sebelum mengirim, dan tes membuktikan rencana "jahat" ditolak. Penjaga sesungguhnya tetap program on-chain.

## Mesin Agent: `packages/agent`

| Folder | Isi |
|---|---|
| `core/` | Tipe data, 3 preset, keputusan strategi, format Rupiah, teks notifikasi |
| `dlmm/` | Konfigurasi pool & token, matematika bin DLMM, model posisi (nilai, komposisi, IL, vs HODL) |
| `vault/` | Aturan izin keeper (cermin program) dan penyusun rencana transaksi |
| `engine.ts` | Loop: pantau → putuskan → susun rencana → cek izin → kirim → catat |
| `executor.ts` | `PaperExecutor` (simulasi) dan `DevnetExecutor` (dikunci devnet, belum diaktifkan) |
| `sim/` | Harga sintetis + model fee, dan simulasi end-to-end |

### Tiga preset

| Preset | Bentuk likuiditas | Range | Rebalance maks | Batas rugi |
|---|---|---|---|---|
| Santai | Spot (rata) | ±15% | 1×/minggu | 10% |
| Seimbang | Curve (menumpuk di tengah) | ±8% | 3×/minggu | 8% |
| Aktif | Bid-Ask (menumpuk di tepi) | ±4% | 7×/minggu | 6% |

### Keputusan setiap tick

Urutan prioritas: izin tidak valid / langganan habis → **jeda**; rugi vs modal melewati batas → **tarik semua**;
harga keluar range lebih dari 30 menit → **rebalance** (kalau jatah minggu ini masih ada, kalau tidak → kirim alert);
fee yang belum diambil cukup besar dibanding biaya transaksi → **compound**; selain itu **diam**.

### Contoh simulasi (30 hari, modal Rp 10 juta, kurs asumsi Rp 16.500)

Hasil `npm run sim` dengan harga sintetis dan model fee kasar. Ini untuk menguji logika, **bukan** perkiraan hasil.

| Pasar | Santai | Seimbang | Aktif |
|---|---|---|---|
| Datar | +4,1% | +5,4% | −6,2% (kena batas rugi) |
| Naik kuat | +9,4% | +14,6% | +0,4% |
| Turun kuat | −0,6% | +3,9% | −6,0% (kena batas rugi) |

Pelajarannya untuk produk: preset Aktif sering rebalance dan biayanya menumpuk. Untuk pemula, default ke Santai/Seimbang.

## Data & app

- Migrasi `apps/platform/supabase/migrations/20261130120000_agent_foundation.sql`: wallet Solana (base58),
  preset `santai/seimbang/aktif`, kolom `network` (hanya `solana-devnet`), `vault_address`, `keeper_address`,
  pool Meteora DLMM SOL/USDC, tabel langganan `agent_plans` + `agent_subscriptions`, go-live butuh langganan aktif.
- Halaman `/agent` di platform: hubungkan Phantom/Solflare, pilih preset, tanda tangan pesan izin.
- Notifikasi: `core/alerts.ts` menyusun teks WA/Telegram berbahasa Indonesia dengan angka Rupiah.

## Risiko yang tersisa (jujur)

- Keeper tidak bisa mencuri, tapi **bisa membuat rugi**: rebalance terlalu sering, atau swap di harga buruk
  (dibatasi `min_amount_out` dan slippage). Batas rugi dan jatah rebalance mingguan ada untuk membatasi ini.
- Program `asym-vault` **belum diaudit** dan belum di-deploy. Program ID di kode masih placeholder.
  Wajib audit sebelum menyentuh mainnet.
- Model fee simulasi masih kasar dan perlu dikalibrasi dengan data pool sungguhan.
- Risiko Meteora DLMM sendiri (bug program, pool yang dimanipulasi) tetap ada.

## Langkah berikutnya

1. Build SBF (`anchor build`) dan deploy `asym-vault` ke devnet; ganti program ID placeholder.
2. `DevnetExecutor` dengan SDK `@meteora-ag/dlmm` untuk menyusun instruksi sungguhan dan membaca posisi dari chain.
3. Halaman `/agent`: buat brankas & deposit dari wallet member, tombol cabut keeper.
4. Kirim notifikasi lewat bot Telegram / WhatsApp Business, sumber kurs USD/IDR harian.
5. Kalibrasi model fee dengan data pool devnet/mainnet (read-only).
6. Audit keamanan program sebelum mainnet.
