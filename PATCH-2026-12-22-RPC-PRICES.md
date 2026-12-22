# Multi-chain RPC, CI and CoinGecko patch — 2026-12-22

## Fixed in source
- TSC read operations now use a dedicated TSC RPC provider even when the connected wallet/global provider remains on Numen.
- TSC read-only mode remains identified as TSC for pool discovery and price reads even when deployment verification locks writes.
- TSC pool discovery uses the selected TSC provider for factory, pair and token metadata calls.
- Switching the DEX network refreshes the currently visible pools, liquidity view and price dashboard.
- TSC quote reads use the dedicated TSC reader; transaction writes still require wallet chain switching and use the wallet signer.
- TSC main RPC is set to the documented `https://mainnet-rpc.tscscan.com`; Thirdweb remains the fallback.
- Pool overview errors now expose the chain-specific RPC/contract error instead of only saying "Pool data unavailable".
- CoinGecko `/simple/price` is integrated for the supplied IDs `numen,ttcoin`, with INR/USD, timestamp, and graceful missing/unavailable handling. These are reference market prices, not DEX quotes.
- Corrected Numen native pair funding: liquidity and buy swaps now transfer NUMN to the pair through the `0x0802` native-token precompile instead of a raw EVM value call. The screenshots show the raw pair value-transfer preflight failing while the fee transfer through `0x0802` succeeds; the router now uses the same supported precompile path for pair funding.
- Updated the source audit to warn when the WNUMN router manifest is explicitly pending instead of treating an empty pending manifest address as a source mismatch.

## Checks
- `node --check frontend/app.js`
- `node --check frontend/config.js`
- `node scripts/check-frontend.js`
- `node scripts/check-tsc-frontend-abi.js`
- `node scripts/source-audit.js`

## Not claimed / still requires live verification
This source patch does not deploy contracts, change on-chain liquidity, or prove a router/pair is correct on mainnet. Before enabling production swaps, independently verify live code and constructor state, the factory/pair addresses, wrapped-native balances/reserves, token approvals, and successful small-value buy/sell receipts on both chains. CoinGecko may return no result if either supplied coin ID is not listed or may rate-limit requests.
