# ASYM Agent: arsitektur pondasi

Agent mengelola posisi concentrated liquidity milik member: memantau harga, memindahkan range saat harga keluar (rebalance), dan memasukkan kembali fee ke posisi (compound). Dokumen ini menjelaskan pilihan dasarnya dengan bahasa sederhana.

> **Status fase ini:** simulasi + persiapan testnet. Tidak ada dana sungguhan. Mainnet ditolak di tiga tempat: kode executor, database (`chain_id` hanya testnet), dan daftar konfigurasi chain.

---

## 1. Tiga prinsip yang tidak bisa ditawar

| Prinsip | Artinya | Dijaga di mana |
|---|---|---|
| **Non-custodial** | Dana dan posisi LP selalu ada di wallet member. ASYM tidak pernah memegang dana. | Smart wallet member + session key berizin terbatas |
| **Izin terbatas & bisa dicabut** | Agent hanya bisa tambah/tarik/rebalance likuiditas di pool whitelist. Tidak bisa transfer ke alamat lain. Member bisa mencabut kapan saja. | Policy on-chain di smart wallet + pemeriksa off-chain (`policy.ts`) |
| **Langganan, bukan performance fee** | Biaya flat per bulan/tahun. Tidak pernah memotong profit. | Tabel `agent_plans` / `agent_subscriptions` tanpa kolom terkait profit |

---

## 2. Pilihan chain & DEX untuk MVP

**Base + Uniswap v3**, mulai di **Base Sepolia** (testnet).

Kenapa:
- **Gas murah.** Rebalance dan compound itu sering. Di Ethereum mainnet biaya gas bisa menghabiskan fee untuk modal kecil; di Base biayanya beberapa sen.
- **Uniswap v3 adalah standar concentrated liquidity.** Materi kelas LP Mastery juga memakai model ini, jadi member belajar dan memakai hal yang sama.
- **Ekosistem smart wallet matang di Base** (ERC-4337, bundler, paymaster), yang dibutuhkan untuk session key.
- Pool awal yang sudah ada di platform (Arbitrum, Base) tetap bisa ditambah nanti; kode dibuat per "deployment" sehingga Arbitrum tinggal menambah alamat.

Pool MVP: **ETH/USDC 0,05%**. Satu pool dulu supaya mudah diawasi.

---

## 3. Gambaran besar

```
 Member (browser, /agent)                      Runner ASYM (server, terjadwal tiap 5 menit)
 ───────────────────────                       ────────────────────────────────────────────
 1. Buat smart wallet (miliknya)               a. Ambil daftar Agent aktif dari Supabase
 2. Setor dana ke smart wallet sendiri         b. Baca harga & posisi dari chain
 3. Pasang session key ASYM dengan policy      c. strategy.decide()  -> hold / rebalance / compound / stop
    (whitelist fungsi, berlaku 7/30/90 hari)   d. actions.plan*()    -> calldata Uniswap v3
 4. Bisa cabut session key kapan saja          e. policy.validateCalls() -> tolak kalau di luar izin
                                               f. executor.execute() -> UserOperation via session key
                                               g. Simpan agent_events + agent_snapshots
```

Session key hanya bisa "menyuruh" smart wallet member memanggil fungsi tertentu. Semua hasil (token, NFT posisi, fee) wajib kembali ke smart wallet itu sendiri.

---

## 4. Isi izin (session permission)

**Boleh:**

| Kontrak | Fungsi | Aturan tambahan |
|---|---|---|
| Uniswap v3 NonfungiblePositionManager | `mint` | hanya pool whitelist, `recipient` = wallet member |
| | `increaseLiquidity` | hanya posisi milik wallet member (lihat catatan) |
| | `decreaseLiquidity`, `burn` | kontrak Uniswap sendiri memastikan hanya posisi milik wallet member |
| | `collect` | `recipient` = wallet member |
| Uniswap SwapRouter02 | `exactInputSingle` | hanya pool whitelist, `recipient` = wallet member, `amountOutMinimum` > 0 |
| Token pool (WETH, USDC) | `approve` | spender hanya position manager atau router |

**Tidak pernah boleh:** `transfer`, `transferFrom`, transfer NFT posisi, `setApprovalForAll`, `multicall`, kontrak di luar daftar, mengirim ETH.

**Catatan penting `increaseLiquidity`:** di Uniswap v3 siapa pun boleh menambah likuiditas ke posisi mana pun. Tanpa aturan khusus, session key bisa saja "menyetor" dana member ke posisi milik orang lain. Karena itu policy on-chain-nya butuh pemeriksaan `positionManager.ownerOf(tokenId) == wallet member`. Pemeriksa off-chain sudah menerapkan ini dan ada tesnya.

Semua aturan di atas dites di `packages/agent/test/policy.test.ts`, termasuk percobaan "jahat" (transfer ke penyerang, approve ke kontrak asing, collect ke alamat lain, dll.) yang semuanya ditolak.

---

## 5. Loop inti

Setiap 5 menit, per Agent:

1. **Cek izin & langganan.** Kalau izin habis/dicabut atau langganan tidak aktif: Agent berhenti mengelola (`pause`). Posisi tetap di wallet member, tidak disentuh.
2. **Stop-loss.** Kalau nilai turun melewati `auto_stop_loss_pct` dari modal awal: tarik semua likuiditas ke wallet member.
3. **Rebalance.** Kalau harga keluar range (atau mendekati tepi, sesuai pilihan member):
   - tunggu 30 menit dulu supaya tidak bolak-balik,
   - hormati jatah `max_rebalances_per_week`,
   - tarik likuiditas + fee, swap seperlunya, buka range baru di sekitar harga sekarang.
   - Mode `notify_only` hanya mengirim notifikasi.
4. **Compound.** Kalau fee terkumpul cukup besar dibanding biaya gas (≥ $5 atau 10x gas): ambil fee dan masukkan lagi ke posisi.

Semua angka setelan sama dengan kolom di tabel `agent_configs` dan form di halaman `/agent`.

---

## 6. Langganan

- `agent_plans`: Agent Lite (1 posisi, maks $5.000) dan Agent Pro (5 posisi, maks $50.000). Harga dibiarkan kosong sampai ditetapkan.
- `agent_subscriptions`: status `active` / `past_due` / `canceled`, periode, referensi payment gateway. Member hanya bisa membaca miliknya; penulisan lewat webhook pembayaran atau admin.
- Akses Agent aktif kalau tier Academy/Private masih berlaku (Agent termasuk di paket) **atau** punya langganan Agent aktif. `agent_go_live` sekarang memeriksa ini.
- Saat langganan berakhir, Agent berhenti mengelola, tapi tidak menarik atau memindahkan apa pun.

---

## 7. Yang sudah ada vs berikutnya

**Sudah ada (PR ini):**
- `packages/agent`: matematika Uniswap v3, strategi, policy izin, penyusun calldata, engine loop, simulator, CLI, 19 tes.
- Migrasi `20261130120000_agent_foundation.sql`: kolom smart wallet & session key, chain dikunci testnet, tabel langganan, go-live butuh langganan.

**Berikutnya (urutan disarankan):**
1. Pilih penyedia smart wallet + modul session key (kandidat: Safe atau Kernel dengan modul ERC-7579 Smart Sessions). Pasang policy di atas sebagai aturan on-chain, termasuk policy kustom `ownerOf`.
2. Runner terjadwal (Cloudflare Worker cron, satu infrastruktur dengan platform) yang membaca Agent dari Supabase dan menulis `agent_events` / `agent_snapshots`.
3. `TestnetExecutor`: kirim UserOperation ke Base Sepolia lewat bundler.
4. Halaman `/agent`: ganti tanda tangan pesan biasa dengan pemasangan session key sungguhan + tombol cabut yang memanggil wallet.
5. Kalibrasi model fee simulasi dengan data pool asli sebelum angka simulasi ditunjukkan ke member.
6. Audit keamanan sebelum mainnet. Mainnet butuh perubahan sadar di tiga tempat yang disebut di atas.

**Risiko yang tersisa dan perlu dijelaskan ke member:** impermanent loss tetap ada, swap saat rebalance bisa terkena slippage (dibatasi `slippage_bps`), dan kontrak Uniswap/smart wallet punya risiko smart contract.
