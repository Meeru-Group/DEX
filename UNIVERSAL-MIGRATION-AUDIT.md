# WTMR Universal Multi-Chain DEX — Source Audit & Migration Gate

**Audited input:** `DEX-main (33).zip`  
**Audit date:** 2026-12-26  
**Disposition:** **NOT production-ready. No contracts deployed and no transactions sent.**

## Executive finding

The uploaded source is a Numen DEX with a staged TSC implementation and a maintenance landing page. It is not yet a three-chain universal DEX. IBVM is absent from the runtime code and chain configuration. The frontend's `index.html` and `maintenance.html` both show maintenance; the live swap UI is not currently served from `index.html`.

## Critical blockers found in source

1. **Numen router address conflict.** `frontend/config.js` points to the owner-specified `0x9159bd24e85f9ab149dcebd6008734ee61d40ba5`. `DEPLOYMENT-MAINNET.json` records `0x2c8e3027508EFd1eb7D753E0Aa26bD952Ea3960`; `DEPLOYMENT-NATIVE-NUMN.json` records `0x6b1f4f97dca2909cac79564f7a9625c6427676db`. The source also has a separate native WNUMN router manifest with no deployment address. These cannot be reconciled from the ZIP alone. **No configured address was changed.** On-chain bytecode, transaction receipt, constructor immutables and router/factory linkage must be independently checked before enabling trading.
2. **TSC violates the no-wrapping requirement.** `tsc-contracts/contracts/TSCDEXRouter.sol` deposits native TC into `WrappedTC` for native swaps and liquidity. This is not a direct-native pool implementation. The existing TSC contracts must remain legacy-only until an explicit compatible design is reviewed.
3. **Numen's native path is chain-specific.** `NumenNativeRouter.sol` uses the `0x...0802` native-token ERC-20-compatible precompile for balance/transfer accounting. `DEXPair.sol` uses `IERC20(token).balanceOf()` for both assets and `SafeERC20` transfers during burn/swap. This is not a portable EVM-native-coin implementation. It relies on Numen runtime semantics and must not be copied unchanged to TSC or IBVM.
4. **IBVM integration is missing.** No `2107` or IBVM runtime integration exists in `frontend/app.js`, chain config, Hardhat network config, contract adapter or deployment manifest. No verified IBVM mainnet RPC/native coin/factory/router details are present in the source.
5. **The current frontend is intentionally in maintenance mode.** `frontend/index.html` and `frontend/maintenance.html` contain only the maintenance page. The 147 KB `frontend/app.js` remains in the archive, but the index page does not load it. The previous frontend checker incorrectly treated the maintenance page as if it were the trading interface; this package updates the checker to recognize the intentional maintenance state.
6. **No universal contracts or bridge exist.** The ZIP contains `DEXFactory`, `DEXPair`, `DEXRouter`, `NumenNativeRouter`, and TSC-specific contracts. It does not contain the requested `WTMRUniversal*` contracts or bridge modules.
7. **Security/build gaps.** No `package-lock.json` or installed dependencies were supplied. The source includes custom AMM contracts and is not independently audited. Static checks do not establish production safety.

## Existing chain facts preserved

| Chain | ID | WTMR | Existing state |
|---|---:|---|---|
| Numen | 32026 | `0xA1795B3C6f74866C7Def1Df390F9E2e403DCA2e9` | Legacy factory/router config retained; router address conflict unresolved |
| TSC | 330844 | `0x21a5A2c8CBd83a6e68b4B14da81DBf6C80dbd57a` | Legacy factory/router/WTWrappedTC metadata retained; current router wraps TC |
| IBVM | 2107 | `0xD9146Aa70d36708E8a42bed356937C4190cB93E4` | WTMR address retained; mainnet RPC, native coin and DEX contracts not supplied/verified |

The machine-readable `UNIVERSAL-CHAIN-REGISTRY.json` records these facts and fails closed (`tradingEnabled: false`) until each chain passes verification. It does not invent IBVM values.

## Compatibility and asset-safety decisions

- Existing routers, factories, pair contracts, LP tokens and user positions were not replaced or migrated.
- The owner-specified Numen router remains unchanged in `frontend/config.js`.
- Existing Numen WNUMN and TSC WrappedTC references remain only as legacy metadata/code. This migration does not create or deploy new wrappers.
- No liquidity migration, approval, signing request, deployment or mainnet transaction was performed.
- Cross-chain bridge status is explicitly unavailable. No provider or verifier was invented.

## Checks performed

| Check | Result |
|---|---|
| `node --check frontend/app.js` | PASS |
| `node --check frontend/config.js` | PASS |
| `node scripts/check-tsc-frontend-abi.js` | PASS (existing TSC ABI/config assertions only) |
| `node scripts/check-rpc-wallet-regressions.js` | PASS (existing static regression assertions only) |
| `node scripts/source-audit.js` | PASS (source assertions only; warns router deployment manifest is pending) |
| Original `node scripts/check-frontend.js` | FAIL because maintenance page has no trading DOM IDs |
| Updated maintenance-aware `node scripts/check-frontend.js` | PASS |
| Solidity compile / unit tests / fork tests | NOT RUN — dependencies absent; no lockfile; no verified fork RPC suite |
| Live mainnet bytecode/state verification | NOT RUN |
| Independent security audit | NOT DONE |

## Why the universal contracts are not fabricated in this migration

The requested native-asset design is not a drop-in extension of the current V2 pair. A native coin is not an ERC-20 contract on ordinary EVM chains. A correct design needs chain-specific custody/accounting and settlement semantics, including how pairs receive native value, expose reserves, pay native outputs, handle forced ETH/value, and remain safe under callbacks/reentrancy. Numen's precompile path is a chain-specific exception. TSC's current `WrappedTC` route is explicitly contrary to the new requirement. IBVM runtime semantics are not yet known.

Shipping speculative `WTMRUniversalFactory/Router/Pair` and bridge verifier contracts without those facts would be placeholder code disguised as production software. This audit package deliberately does not do that.

## Required next gates before implementation can be called complete

1. Verify the intended Numen router from its official deployment receipt and on-chain runtime/immutable state; reconcile the three addresses without guessing.
2. Obtain TSC factory/router/pair ABIs and verify live bytecode, token ordering, reserves, fee math, LP behavior and native TC transfer semantics. Design a no-wrapper native pair only if the chain supports safe native-value custody.
3. Confirm IBVM mainnet RPC from an authoritative source, chain ID 2107, native currency, EVM compatibility, transaction/finality semantics, explorer and existing WTMR bytecode.
4. Choose one common AMM accounting model. The code can be shared, but deployments and pools remain chain-local. Specify a chain adapter interface and security invariants before coding.
5. Implement universal contracts and adapter/registry modules; add unit tests, invariant/fuzz tests and chain-specific fork simulations.
6. Implement the multi-chain frontend/SDK and wallet flow. Keep bridge controls disabled until a real provider/protocol and verifier are selected.
7. Obtain independent smart-contract audit and explicit owner authorization before any mainnet deployment.

## Files changed in this audit handoff

- `scripts/check-frontend.js` — understands that the current index is a maintenance landing page and no longer reports absent trading UI IDs as a false regression.
- `UNIVERSAL-CHAIN-REGISTRY.json` — fail-closed Phase 1 chain registry with known facts and explicit unknowns.
- `UNIVERSAL-MIGRATION-AUDIT.md` — this audit and implementation gate report.

This ZIP is an **audited migration handoff**, not a completed universal DEX release. The production trading interface remains in maintenance mode.


## Follow-up verification gate — 2026-12-26

### IBVM chain-ID conflict discovered

The supplied Phase 1 configuration says **IBVM Mainnet = chain ID 2107**. Published network information does not support that pairing:

- The official IBVM site identifies **chain ID 2105**, RPC `https://rpc-mainnet.ibvm.io`, and native gas symbol `IBVM` as Mainnet. See [IBVM official docs](https://ibvm.io/docs) and [IBVM network statistics](https://ibvm.io/statistics).
- An independent explorer/network index lists **2107 as IBVM Testnet** and 2105 as Mainnet. See [ExplorerScan IBVM network listing](https://explorerscan.com/network/ibvm).

Therefore this source tree does **not** configure 2107 as a mainnet. The requested chain ID is retained as `requestedChainId`, while `chainId` is null and trading remains disabled. The candidate 2105 network must not be enabled until the supplied WTMR address `0xD9146Aa70d36708E8a42bed356937C4190cB93E4` is verified on that network and the owner confirms that 2105 is intended.

### Numen router candidate audit tooling

Added `scripts/audit-numen-router-candidates.js` and `npm run audit:numen-routers`. This is a read-only RPC audit of the three conflicting candidates:

- owner-configured `0x9159bd24e85f9ab149dcebd6008734ee61d40ba5`
- deployment-manifest `0x2c8e3027508EFd1eb7D753E0Aa26bD952Ea3960`
- native-router-manifest `0x6b1f4f97dca2909cac79564f7a9625c6427676db`

It checks the RPC chain ID, code presence, runtime byte length/hash, and available `factory`, `nativeNUMN`, `wnumN`, and `feeRecipient` getters. It does not select or change a router. The execution environment used for this handoff could not resolve the Numen RPC host, so the live RPC audit was **not run**. Run `npm run audit:numen-routers` in an environment with RPC access and preserve the JSON output before any router decision.

