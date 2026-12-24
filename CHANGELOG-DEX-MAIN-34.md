# DEX-main (34) — Small LP Balance / Remove Liquidity Fix

## User-visible problem
The liquidity panel formatted LP balances to only six fractional decimal places. A real non-zero position such as `0.00000001897366496 NLP` was displayed as `0 NLP`, which made the Remove Liquidity interface misleading. The MAX LP handler also always used the Numen pool/provider path, even when the selected network was TSC.

## Changes
- Added `formatLpBalance()` to display non-zero LP balances at full token precision instead of rounding tiny balances down to zero.
- Added `readCurrentLpPosition()` to retrieve the current network's pair, LP balance and LP decimals through the chain-ID-validated read RPC.
- Updated MAX LP to work on both Numen and TSC, populate the exact on-chain LP balance (without six-decimal rounding), and display the actual pair.
- Updated Numen and TSC removal preflight to read LP decimals from the pair contract (fallback to 18 only if the decimals call is unavailable).
- Updated Numen/TSC balance checks and allowance reads to use the validated chain-specific RPC reader.
- Updated Numen removal minimum-output calculation and gas estimation to use the validated Numen reader.
- Added `decimals()` to the pair ABIs used by the LP flow.

## Safety behaviour
- MAX LP only fills the amount; it does not approve or submit a transaction.
- A wallet with exactly zero raw LP units still cannot remove liquidity.
- A tiny non-zero LP amount can proceed to the normal allowance, `eth_call` preflight and gas estimation checks.
- The pair contracts require both underlying token outputs to be non-zero. Extremely small LP positions can still correctly fail on-chain with `INSUFFICIENT_OUTPUT`; this cannot be fixed by bypassing contract checks. The UI must not claim such an amount can be withdrawn if the pair would return zero underlying units.
- Existing router, factory, pair and token addresses were not changed.

## Verification
- JavaScript syntax check: performed.
- JSON/package manifest parse: performed.
- Static source audit and frontend checks: run below where supported.
- No live Numen/TSC RPC call, approval, or removal transaction was performed. Mainnet withdrawal remains subject to wallet network, LP balance, allowance, router compatibility, pair output and gas checks.
