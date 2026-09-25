# Real Pool/Liquidity Fix

This revision is real-only.

## Fixed
- A confirmed `createPair` transaction is now parsed for the actual `PairCreated` event.
- The real pair address is retained and displayed after the transaction.
- Reads are synchronized to the confirmed block before UI refresh.
- Add Liquidity never submits `addLiquidityNUMN` while the pair is absent.
- Add Liquidity can create the real pair first, then performs an on-chain static precheck.
- Remove Liquidity checks actual LP balance and allowance and performs an on-chain static precheck.
- Pool list filters only pairs that actually contain native NUMN.
- Liquidity UI distinguishes `No pool` from `Pool exists but wallet has 0 LP`.
- No fake pools, reserves, balances, LP amounts, transaction hashes, or success states were added.

## Important
The frontend cannot make an already-deployed smart contract behave differently. If the actual Mainnet router contract itself has a logic problem, the router must be replaced by a newly audited/deployed contract. This package does not pretend a contract-level issue is fixed by UI code.
