# DEX-main (31) — Change Log and Verification Report

Date: 2026-12-24

## Changes made

### Wallet connection
- Added a single-flight guard around `connect()` so concurrent UI actions reuse one pending connection request.
- Removed the `wallet_requestPermissions` call before `eth_requestAccounts`. Calling both methods in sequence can produce duplicate permission prompts in some injected wallets.
- The account request remains user-initiated through the Connect Wallet control or an explicit transaction action that requires a connected wallet. No page-load account permission request was added.
- Chain switching remains an explicit transaction-action flow. The code does not switch networks during page load or passive browsing.

### RPC manager and network safety
- Added a shared RPC provider factory with a 12-second request timeout.
- Added explicit `eth_chainId` validation and a block-height health check before admitting RPC endpoints.
- Added an ethers `FallbackProvider` with quorum 1 for endpoints that independently pass the expected chain-ID check.
- TSC primary and fallback endpoints are both checked against chain ID 330844 before being used.
- Numen currently has only its official primary RPC configured. No second Numen endpoint is identified as officially supported and verified in the source material; a third-party endpoint was deliberately not promoted to a trusted fallback.
- TSC deployment verification now reads through the validated TSC RPC manager instead of trying the current wallet provider first. This avoids a wrong-network wallet RPC causing an early false deployment-verification failure.

### TSC liquidity workflow
- TSC token metadata, TC balance, token balance and liquidity-plan reads now use the validated TSC read provider.
- TSC allowance reads, approval simulations, pair-creation simulations, add/remove-liquidity simulations and gas estimation now use the chain-ID-validated TSC RPC manager. Actual approval and liquidity transactions still use the wallet signer after the user explicitly initiates the action and the wallet chain is confirmed as 330844.
- Existing factory/router/wrapped-TC addresses and ABI signatures were preserved.
- TSC deployment verification still checks runtime bytecode hashes and router constructor-bound state before enabling writes.

### Tests and project metadata
- Added `scripts/check-rpc-wallet-regressions.js`.
- Added `npm run check:rpc-wallet` and included it in `npm run check`.
- Existing frontend DOM/config and TSC ABI checks remain enabled.

## Root-cause assessment

### TSC
The source contained two concrete reliability defects:
1. The old RPC health probe could replace the TSC reader with a fallback provider after only a block-height read; it did not independently check that endpoint's actual `eth_chainId`.
2. TSC deployment verification tried the currently connected wallet provider before its public RPCs. A wallet connected to another network could therefore fail deployment checks before the correct TSC RPC was tried. Liquidity planning also depended on the ambient `provider`, rather than an explicitly selected TSC read provider.

These paths are corrected in this revision. This does not prove that the deployed TSC contracts or a particular token/pair are correct; that still requires live mainnet calls.

### Numen
The exact failing on-chain call has **not** been established from the supplied ZIP. The router source's `swapExactNUMNForTokens` path:
1. calculates and transfers the platform fee through the native NUMN ERC-20 precompile;
2. resolves and validates the native/token pair;
3. transfers net NUMN through the precompile;
4. calls `quote`;
5. calls the pair's `swap`.

The supplied notes report that isolated transfers pass and the complete router call reverts. That narrows the failure to the composed router/pair execution or RPC simulation behavior, but does not identify which internal call reverts. There is no failed transaction hash, trace, live RPC execution result, or verified deployed runtime/source match in the ZIP. No speculative Solidity change or address substitution was made.

There is also a material deployment-record inconsistency:
- `frontend/config.js` pins router `0x9159bd24e85f9ab149dcebd6008734ee61d40ba5`.
- `DEPLOYMENT-NATIVE-WNUMN-ROUTER.json` still records `nativeWnumNRouter` as empty and status `awaiting-v3-deployment`.
- `DEPLOYMENT-NATIVE-NUMN.json` records a different historical native router (`0x6b1f...`).
- `DEPLOYMENT-MAINNET.json` records yet another historical router (`0x2c8e...`).

The frontend checks the configured router's bytecode and immutable getters, but those checks alone do not prove that the deployed runtime matches the exact source in this ZIP. The addresses were not changed.

## Verification status

### Verified in this build environment
- `node --check frontend/app.js`
- `node scripts/check-frontend.js`
- `node scripts/check-tsc-frontend-abi.js`
- `node scripts/check-rpc-wallet-regressions.js`
- Project ZIP structure and required source/config files retained.

### Not verified / requires live mainnet testing
- Numen full `swapExactNUMNForTokens` preflight and actual transaction.
- Numen native precompile behavior when invoked inside the deployed router and pair call path.
- Numen deployed router runtime/source equivalence and immutable state at the pinned address.
- TSC RPC endpoint availability from the user's wallet/device.
- TSC deployed code hashes, router state, pair state, allowance and full `addLiquidityTC` simulation on chain.
- Wallet popup behavior across MetaMask, Brave and mobile injected wallets.
- Solidity compilation and full end-to-end tests. Dependencies were not installed in this build environment.

## Important deployment input still missing
A second Numen mainnet RPC endpoint that is officially supported or independently verified is not present in the project or official network configuration. The official Numen network configuration currently identifies `https://rpc.numen-network.org` as its HTTP RPC. The project therefore keeps that as the sole Numen endpoint rather than silently trusting a third-party RPC.

No successful transaction is claimed by this changelog.
