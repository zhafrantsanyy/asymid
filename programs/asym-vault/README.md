# asym-vault

Program Solana (Anchor 0.31) untuk brankas non-custodial ASYM Agent.

- Setiap member punya brankas sendiri: PDA `["vault", member]`. Token dan posisi Meteora DLMM dimiliki brankas.
- Hanya member yang bisa menarik token keluar, dan hanya ke token account miliknya sendiri.
- Kunci keeper (Agent) hanya bisa memanggil `keeper_dlmm`, yang meneruskan satu instruksi Meteora DLMM dari
  daftar putih setelah memeriksa aturan akun (otoritas, pemilik posisi, pool whitelist, token account,
  pembayar & penerima rent, slippage swap). Tidak ada instruksi transfer untuk keeper.
- Member bisa `revoke_keeper` kapan saja; izin keeper punya tanggal kedaluwarsa.

**Status: belum diaudit, belum di-deploy.** Program ID di `declare_id!` masih placeholder.
Hanya untuk devnet sampai ada audit.

```bash
cargo test           # tes unit aturan (host)
anchor build         # build SBF (butuh Solana + Anchor CLI), langkah berikutnya
```

Cermin aturan yang sama di TypeScript: `packages/agent/src/vault/policy.ts`.
