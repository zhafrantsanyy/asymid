# @asym/agent

Mesin ASYM Agent: auto-LP non-custodial untuk Uniswap v3 di Base. **Fase ini simulasi/testnet saja.**

Arsitektur dan alasan pilihan: [`docs/agent/ARSITEKTUR.md`](../../docs/agent/ARSITEKTUR.md).

## Jalankan

Butuh Node.js 22.18+ (menjalankan TypeScript langsung, tanpa build).

```bash
cd packages/agent
npm install
npm test                 # 19 tes: matematika, strategi, izin, simulasi
npm run typecheck
npm run sim              # simulasi 30 hari, 3 preset x 3 skenario pasar
npm run sim -- --days 90 --capital 2000 --seed 7
```

## Isi

| File | Fungsi |
|---|---|
| `src/config.ts` | Chain (hanya testnet), alamat Uniswap v3 Base Sepolia, pool whitelist, default engine |
| `src/v3math.ts` | Matematika concentrated liquidity (tick, likuiditas, jumlah token) |
| `src/position.ts` | Keadaan posisi + metrik (nilai, fee, IL, vs HODL) |
| `src/strategy.ts` | Keputusan per tick: hold / rebalance / compound / stop / alert / pause |
| `src/policy.ts` | Izin session key + pemeriksa yang menolak semua di luar whitelist |
| `src/actions.ts` | Susun calldata Uniswap v3 (mint, tarik, swap, compound) |
| `src/engine.ts` | Loop: putuskan → susun → periksa izin → kirim → catat |
| `src/executor.ts` | `PaperExecutor` (simulasi) dan `TestnetExecutor` (belum aktif, menolak mainnet) |
| `src/sim/` | Generator harga & simulator |

Model fee di simulator masih perkiraan kasar. Jangan tunjukkan angka simulasi ke member sebagai janji hasil.
