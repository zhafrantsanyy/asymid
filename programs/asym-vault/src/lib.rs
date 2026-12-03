//! ASYM Vault: brankas non-custodial per member untuk ASYM Agent di Solana.
//!
//! - Setiap member punya satu brankas (PDA `["vault", member]`). Token dan posisi Meteora DLMM dimiliki brankas.
//! - Hanya member yang bisa menarik dana keluar (`withdraw_token`) dan hanya ke token account miliknya sendiri.
//! - Agent memegang kunci `keeper`. Keeper tidak punya instruksi transfer. Ia hanya bisa meminta brankas
//!   memanggil instruksi DLMM yang ada di tabel `RULES`, dengan aturan akun yang ketat:
//!     * otoritas posisi = brankas, posisi yang disentuh = milik brankas,
//!     * pool (lb_pair) harus ada di whitelist brankas,
//!     * semua token account yang menerima/mengirim dana = milik brankas,
//!     * rent dibayar keeper, dikembalikan ke brankas/member,
//!     * swap wajib punya batas minimum hasil dan tanpa host fee.
//! - Member bisa mencabut keeper kapan saja (`revoke_keeper`), dan izin keeper punya tanggal kedaluwarsa.
//!
//! Tabel aturan ini sama dengan `packages/agent/src/vault/policy.ts`.
//! Status: draf untuk devnet. Wajib audit keamanan sebelum dana sungguhan.

use anchor_lang::prelude::*;
use anchor_lang::solana_program::{
    instruction::{AccountMeta, Instruction},
    program::invoke_signed,
};

declare_id!("DFDNRRv2iTU7gmuTo7KiS26HQHqCMmvuo94FN9kT9QdE");

/// Program Meteora DLMM (sama di devnet & mainnet).
pub const DLMM_PROGRAM_ID: Pubkey = pubkey!("LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo");
pub const TOKEN_PROGRAM_ID: Pubkey = pubkey!("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
pub const TOKEN_2022_PROGRAM_ID: Pubkey = pubkey!("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb");

pub const MAX_PAIRS: usize = 4;
pub const VAULT_SEED: &[u8] = b"vault";

/// Aturan per instruksi DLMM. Indeks akun mengikuti IDL @meteora-ag/dlmm@1.9.14.
pub struct Rule {
    pub name: &'static str,
    pub discriminator: [u8; 8],
    /// akun yang harus = brankas (penanda tangan lewat PDA)
    pub authority: usize,
    /// akun posisi yang sudah ada; wajib milik brankas
    pub position: Option<usize>,
    pub lb_pair: Option<usize>,
    pub vault_tokens: &'static [usize],
    pub payer: Option<usize>,
    pub rent_receiver: Option<usize>,
    pub host_fee: Option<usize>,
    pub min_accounts: usize,
    pub is_swap: bool,
}

pub const RULES: [Rule; 7] = [
    Rule { name: "initialize_position2", discriminator: [143, 19, 242, 145, 213, 15, 104, 115], authority: 3, position: None, lb_pair: Some(2), vault_tokens: &[], payer: Some(0), rent_receiver: None, host_fee: None, min_accounts: 7, is_swap: false },
    Rule { name: "add_liquidity_by_strategy2", discriminator: [3, 221, 149, 218, 111, 141, 118, 213], authority: 9, position: Some(0), lb_pair: Some(1), vault_tokens: &[3, 4], payer: None, rent_receiver: None, host_fee: None, min_accounts: 14, is_swap: false },
    Rule { name: "remove_liquidity_by_range2", discriminator: [204, 2, 195, 145, 53, 145, 145, 205], authority: 9, position: Some(0), lb_pair: Some(1), vault_tokens: &[3, 4], payer: None, rent_receiver: None, host_fee: None, min_accounts: 15, is_swap: false },
    Rule { name: "claim_fee2", discriminator: [112, 191, 101, 171, 28, 144, 127, 187], authority: 2, position: Some(1), lb_pair: Some(0), vault_tokens: &[5, 6], payer: None, rent_receiver: None, host_fee: None, min_accounts: 14, is_swap: false },
    Rule { name: "close_position2", discriminator: [174, 90, 35, 115, 186, 40, 147, 226], authority: 1, position: Some(0), lb_pair: None, vault_tokens: &[], payer: None, rent_receiver: Some(2), host_fee: None, min_accounts: 5, is_swap: false },
    Rule { name: "swap2", discriminator: [65, 75, 63, 76, 235, 91, 91, 136], authority: 10, position: None, lb_pair: Some(0), vault_tokens: &[4, 5], payer: None, rent_receiver: None, host_fee: Some(9), min_accounts: 16, is_swap: true },
    Rule { name: "rebalance_liquidity", discriminator: [92, 4, 176, 193, 119, 185, 83, 9], authority: 9, position: Some(0), lb_pair: Some(1), vault_tokens: &[3, 4], payer: Some(10), rent_receiver: None, host_fee: None, min_accounts: 17, is_swap: false },
];

pub fn find_rule(data: &[u8]) -> Option<&'static Rule> {
    if data.len() < 8 {
        return None;
    }
    RULES.iter().find(|r| r.discriminator == data[..8])
}

#[program]
pub mod asym_vault {
    use super::*;

    /// Member membuat brankasnya sendiri dan menunjuk keeper ASYM dengan masa berlaku.
    pub fn init_vault(ctx: Context<InitVault>, keeper: Pubkey, keeper_expires_at: i64, pairs: Vec<Pubkey>) -> Result<()> {
        require!(pairs.len() <= MAX_PAIRS, VaultError::TooManyPairs);
        let v = &mut ctx.accounts.vault;
        v.member = ctx.accounts.member.key();
        v.keeper = keeper;
        v.keeper_expires_at = keeper_expires_at;
        v.revoked = false;
        v.allowed_pairs = [Pubkey::default(); MAX_PAIRS];
        for (i, p) in pairs.iter().enumerate() {
            v.allowed_pairs[i] = *p;
        }
        v.pair_count = pairs.len() as u8;
        v.bump = ctx.bumps.vault;
        Ok(())
    }

    /// Ganti/perpanjang keeper. Hanya member.
    pub fn set_keeper(ctx: Context<MemberOnly>, keeper: Pubkey, keeper_expires_at: i64) -> Result<()> {
        let v = &mut ctx.accounts.vault;
        v.keeper = keeper;
        v.keeper_expires_at = keeper_expires_at;
        v.revoked = false;
        Ok(())
    }

    /// Cabut izin keeper seketika. Hanya member. Tidak bisa diblokir oleh ASYM.
    pub fn revoke_keeper(ctx: Context<MemberOnly>) -> Result<()> {
        ctx.accounts.vault.revoked = true;
        Ok(())
    }

    /// Atur whitelist pool. Hanya member.
    pub fn set_pairs(ctx: Context<MemberOnly>, pairs: Vec<Pubkey>) -> Result<()> {
        require!(pairs.len() <= MAX_PAIRS, VaultError::TooManyPairs);
        let v = &mut ctx.accounts.vault;
        v.allowed_pairs = [Pubkey::default(); MAX_PAIRS];
        for (i, p) in pairs.iter().enumerate() {
            v.allowed_pairs[i] = *p;
        }
        v.pair_count = pairs.len() as u8;
        Ok(())
    }

    /// Tarik token dari brankas ke token account MILIK MEMBER. Hanya member yang bisa memanggil.
    pub fn withdraw_token(ctx: Context<WithdrawToken>, amount: u64, decimals: u8) -> Result<()> {
        let a = &ctx.accounts;
        let tp = a.token_program.key();
        require!(tp == TOKEN_PROGRAM_ID || tp == TOKEN_2022_PROGRAM_ID, VaultError::BadTokenProgram);
        require!(token_owner(&a.source.to_account_info())? == a.vault.key(), VaultError::NotVaultToken);
        require!(token_owner(&a.destination.to_account_info())? == a.member.key(), VaultError::NotMemberToken);

        // SPL Token / Token-2022 TransferChecked = tag 12
        let mut data = Vec::with_capacity(10);
        data.push(12u8);
        data.extend_from_slice(&amount.to_le_bytes());
        data.push(decimals);
        let ix = Instruction {
            program_id: tp,
            accounts: vec![
                AccountMeta::new(a.source.key(), false),
                AccountMeta::new_readonly(a.mint.key(), false),
                AccountMeta::new(a.destination.key(), false),
                AccountMeta::new_readonly(a.vault.key(), true),
            ],
            data,
        };
        let member = a.member.key();
        let seeds: &[&[u8]] = &[VAULT_SEED, member.as_ref(), &[a.vault.bump]];
        invoke_signed(
            &ix,
            &[a.source.to_account_info(), a.mint.to_account_info(), a.destination.to_account_info(), a.vault.to_account_info(), a.token_program.to_account_info()],
            &[seeds],
        )?;
        Ok(())
    }

    /// Keeper meminta brankas memanggil satu instruksi DLMM yang diizinkan.
    /// `remaining_accounts` = akun-akun instruksi DLMM dalam urutan IDL.
    pub fn keeper_dlmm<'info>(ctx: Context<'_, '_, 'info, 'info, KeeperDlmm<'info>>, data: Vec<u8>) -> Result<()> {
        let v = &ctx.accounts.vault;
        let now = Clock::get()?.unix_timestamp;
        require_keys_eq!(ctx.accounts.keeper.key(), v.keeper, VaultError::NotKeeper);
        require!(!v.revoked, VaultError::KeeperRevoked);
        require!(now < v.keeper_expires_at, VaultError::KeeperExpired);
        require_keys_eq!(ctx.accounts.dlmm_program.key(), DLMM_PROGRAM_ID, VaultError::WrongProgram);

        let rule = find_rule(&data).ok_or(error!(VaultError::InstructionNotAllowed))?;
        let accs = ctx.remaining_accounts;
        require!(accs.len() >= rule.min_accounts, VaultError::MissingAccounts);

        let vault_key = v.key();
        require_keys_eq!(accs[rule.authority].key(), vault_key, VaultError::WrongAuthority);

        if let Some(i) = rule.position {
            require!(position_owner(&accs[i])? == vault_key, VaultError::PositionNotOwned);
        }
        if let Some(i) = rule.lb_pair {
            let pair = accs[i].key();
            let allowed = v.allowed_pairs[..v.pair_count as usize].iter().any(|p| *p == pair);
            require!(allowed, VaultError::PairNotAllowed);
        }
        for &i in rule.vault_tokens {
            require!(token_owner(&accs[i])? == vault_key, VaultError::NotVaultToken);
        }
        if let Some(i) = rule.payer {
            require_keys_eq!(accs[i].key(), v.keeper, VaultError::PayerMustBeKeeper);
        }
        if let Some(i) = rule.rent_receiver {
            let r = accs[i].key();
            require!(r == vault_key || r == v.member, VaultError::BadRentReceiver);
        }
        if let Some(i) = rule.host_fee {
            require_keys_eq!(accs[i].key(), DLMM_PROGRAM_ID, VaultError::HostFeeNotAllowed);
        }
        if rule.is_swap {
            // swap2 args: amount_in u64, min_amount_out u64, ...
            require!(data.len() >= 24, VaultError::BadData);
            let min_out = u64::from_le_bytes(data[16..24].try_into().unwrap());
            require!(min_out > 0, VaultError::NoSlippageLimit);
        }

        // Teruskan ke DLMM; brankas menandatangani lewat seed PDA.
        let metas: Vec<AccountMeta> = accs
            .iter()
            .map(|a| AccountMeta {
                pubkey: a.key(),
                is_signer: a.is_signer || a.key() == vault_key,
                is_writable: a.is_writable,
            })
            .collect();
        let ix = Instruction { program_id: DLMM_PROGRAM_ID, accounts: metas, data };
        let mut infos: Vec<AccountInfo<'info>> = accs.to_vec();
        infos.push(ctx.accounts.dlmm_program.to_account_info());
        let member = v.member;
        let seeds: &[&[u8]] = &[VAULT_SEED, member.as_ref(), &[v.bump]];
        invoke_signed(&ix, &infos, &[seeds])?;
        Ok(())
    }
}

/// Pemilik token account SPL (offset 32..64), dengan cek bahwa akunnya memang milik program token.
pub fn token_owner(acc: &AccountInfo) -> Result<Pubkey> {
    require!(*acc.owner == TOKEN_PROGRAM_ID || *acc.owner == TOKEN_2022_PROGRAM_ID, VaultError::NotTokenAccount);
    let d = acc.try_borrow_data()?;
    require!(d.len() >= 64, VaultError::NotTokenAccount);
    Ok(Pubkey::new_from_array(d[32..64].try_into().unwrap()))
}

/// Pemilik posisi DLMM (PositionV2: discriminator 8 + lb_pair 32 + owner 32).
pub fn position_owner(acc: &AccountInfo) -> Result<Pubkey> {
    require!(*acc.owner == DLMM_PROGRAM_ID, VaultError::PositionNotOwned);
    let d = acc.try_borrow_data()?;
    require!(d.len() >= 72, VaultError::PositionNotOwned);
    Ok(Pubkey::new_from_array(d[40..72].try_into().unwrap()))
}

#[account]
#[derive(InitSpace)]
pub struct Vault {
    pub member: Pubkey,
    pub keeper: Pubkey,
    pub keeper_expires_at: i64,
    pub revoked: bool,
    pub allowed_pairs: [Pubkey; MAX_PAIRS],
    pub pair_count: u8,
    pub bump: u8,
}

#[derive(Accounts)]
pub struct InitVault<'info> {
    #[account(mut)]
    pub member: Signer<'info>,
    #[account(init, payer = member, space = 8 + Vault::INIT_SPACE, seeds = [VAULT_SEED, member.key().as_ref()], bump)]
    pub vault: Account<'info, Vault>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct MemberOnly<'info> {
    pub member: Signer<'info>,
    #[account(mut, has_one = member, seeds = [VAULT_SEED, member.key().as_ref()], bump = vault.bump)]
    pub vault: Account<'info, Vault>,
}

#[derive(Accounts)]
pub struct WithdrawToken<'info> {
    pub member: Signer<'info>,
    #[account(has_one = member, seeds = [VAULT_SEED, member.key().as_ref()], bump = vault.bump)]
    pub vault: Account<'info, Vault>,
    /// CHECK: diverifikasi manual: token account milik brankas
    #[account(mut)]
    pub source: UncheckedAccount<'info>,
    /// CHECK: diverifikasi manual: token account milik member
    #[account(mut)]
    pub destination: UncheckedAccount<'info>,
    /// CHECK: mint diverifikasi oleh program token (TransferChecked)
    pub mint: UncheckedAccount<'info>,
    /// CHECK: harus program Token atau Token-2022 (dicek di instruksi)
    pub token_program: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct KeeperDlmm<'info> {
    #[account(mut)]
    pub keeper: Signer<'info>,
    #[account(seeds = [VAULT_SEED, vault.member.as_ref()], bump = vault.bump)]
    pub vault: Account<'info, Vault>,
    /// CHECK: harus program Meteora DLMM (dicek di instruksi)
    pub dlmm_program: UncheckedAccount<'info>,
}

#[error_code]
pub enum VaultError {
    #[msg("Terlalu banyak pool di whitelist")]
    TooManyPairs,
    #[msg("Penanda tangan bukan keeper brankas ini")]
    NotKeeper,
    #[msg("Izin keeper sudah dicabut")]
    KeeperRevoked,
    #[msg("Izin keeper sudah kedaluwarsa")]
    KeeperExpired,
    #[msg("Hanya program Meteora DLMM yang boleh dipanggil")]
    WrongProgram,
    #[msg("Instruksi DLMM ini tidak diizinkan")]
    InstructionNotAllowed,
    #[msg("Daftar akun tidak lengkap")]
    MissingAccounts,
    #[msg("Otoritas posisi harus brankas member")]
    WrongAuthority,
    #[msg("Posisi bukan milik brankas")]
    PositionNotOwned,
    #[msg("Pool tidak ada di whitelist brankas")]
    PairNotAllowed,
    #[msg("Bukan token account")]
    NotTokenAccount,
    #[msg("Token hanya boleh keluar-masuk akun milik brankas")]
    NotVaultToken,
    #[msg("Penarikan hanya ke token account milik member")]
    NotMemberToken,
    #[msg("Rent harus dibayar keeper")]
    PayerMustBeKeeper,
    #[msg("Pengembalian rent harus ke brankas atau member")]
    BadRentReceiver,
    #[msg("Swap tidak boleh mengirim fee ke pihak lain")]
    HostFeeNotAllowed,
    #[msg("Swap tanpa batas slippage ditolak")]
    NoSlippageLimit,
    #[msg("Data instruksi tidak valid")]
    BadData,
    #[msg("Program token tidak dikenal")]
    BadTokenProgram,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rules_have_unique_discriminators() {
        for (i, a) in RULES.iter().enumerate() {
            for b in RULES.iter().skip(i + 1) {
                assert_ne!(a.discriminator, b.discriminator, "{} vs {}", a.name, b.name);
            }
        }
    }

    #[test]
    fn only_listed_instructions_are_found() {
        assert!(find_rule(&[65, 75, 63, 76, 235, 91, 91, 136, 0, 0]).is_some()); // swap2
        assert!(find_rule(&[0, 0, 0, 0, 0, 0, 0, 0]).is_none());
        assert!(find_rule(&[1, 2, 3]).is_none());
    }

    #[test]
    fn authority_and_tokens_within_min_accounts() {
        for r in RULES.iter() {
            assert!(r.authority < r.min_accounts, "{}", r.name);
            for &t in r.vault_tokens {
                assert!(t < r.min_accounts, "{}", r.name);
            }
        }
    }

    #[test]
    fn token_owner_rejects_non_token_accounts() {
        let key = Pubkey::new_unique();
        let fake_owner = Pubkey::new_unique();
        let mut lamports = 0u64;
        let mut data = vec![0u8; 165];
        let acc = AccountInfo::new(&key, false, true, &mut lamports, &mut data, &fake_owner, false, 0);
        assert!(token_owner(&acc).is_err());
    }

    #[test]
    fn token_owner_reads_owner_field() {
        let key = Pubkey::new_unique();
        let vault = Pubkey::new_unique();
        let mut lamports = 0u64;
        let mut data = vec![0u8; 165];
        data[32..64].copy_from_slice(vault.as_ref());
        let acc = AccountInfo::new(&key, false, true, &mut lamports, &mut data, &TOKEN_PROGRAM_ID, false, 0);
        assert_eq!(token_owner(&acc).unwrap(), vault);
    }

    #[test]
    fn position_owner_requires_dlmm_account() {
        let key = Pubkey::new_unique();
        let vault = Pubkey::new_unique();
        let mut lamports = 0u64;
        let mut data = vec![0u8; 200];
        data[40..72].copy_from_slice(vault.as_ref());
        let other = Pubkey::new_unique();
        let acc = AccountInfo::new(&key, false, true, &mut lamports, &mut data, &other, false, 0);
        assert!(position_owner(&acc).is_err());
        let mut lamports2 = 0u64;
        let mut data2 = vec![0u8; 200];
        data2[40..72].copy_from_slice(vault.as_ref());
        let acc2 = AccountInfo::new(&key, false, true, &mut lamports2, &mut data2, &DLMM_PROGRAM_ID, false, 0);
        assert_eq!(position_owner(&acc2).unwrap(), vault);
    }
}
