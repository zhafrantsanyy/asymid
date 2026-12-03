# @asym/agent

Mesin ASYM Agent: bot LP sederhana di **Solana / Meteora DLMM** yang menjaga posisi member
(pindah range, compound fee, tarik semua saat batas rugi). Non-custodial lewat brankas
[`programs/asym-vault`](../../programs/asym-vault). Arsitektur lengkap: [`docs/agent/ARSITEKTUR.md`](../../docs/agent/ARSITEKTUR.md).

**Simulasi dan devnet saja. Tidak ada dana sungguhan.** Mainnet ditolak di kode.

## Menjalankan

Butuh Node 22+ (TypeScript dijalankan langsung, tanpa build). Tidak ada dependency runtime.

```bash
npm install
npm test            # 20 tes: matematika DLMM, strategi, Rupiah, notifikasi, simulasi, izin brankas
npm run typecheck
npm run sim         # 30 hari, 3 preset × 3 skenario pasar, angka dalam Rupiah
npm run sim -- --days 90 --modal 15000000 --kurs 16500 --price 150 --seed 7
```

## Isi

- `src/core/` preset Santai/Seimbang/Aktif, keputusan strategi, format Rupiah, teks notifikasi WA/Telegram
- `src/dlmm/` pool & token, matematika bin, model posisi (nilai, IL, vs simpan saja)
- `src/vault/` aturan izin keeper (cermin program on-chain) dan penyusun rencana transaksi
- `src/engine.ts` loop Agent; `src/executor.ts` paper/devnet; `src/sim/` simulasi

Setiap rencana transaksi dicek terhadap izin brankas sebelum dikirim. Kalau satu instruksi saja ditolak,
tidak ada yang dikirim dan member mendapat alert.
