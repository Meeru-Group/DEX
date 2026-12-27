# WTMR Universal DEX — Stage 3: Chain-aware SDK foundation

Date: 2026-12-26

## Implemented

- `frontend/universal/chain-registry.js`
  - Central registry for Numen, TSC and IBVM.
  - Chain ID validation.
  - Universal-router write gate (closed on every chain until deployment and audit).
  - Legacy write gates (Numen requires runtime verification; TSC disabled pending bytecode/ABI verification; IBVM disabled).
- `frontend/universal/native-asset.js`
  - Explicit native-vs-ERC20 asset representation.
  - Native transaction value encoding.
  - Rejects ERC-20 approval flow for native assets.
  - Does not create or select wrapped native tokens.
- `frontend/universal/README.md`
  - Load order, integration contract, and native AMM design constraints.
- `scripts/check-universal-sdk.js`
  - Tests chain identity gates, fail-closed deployment gates, native value encoding, and no-approval behavior.
- `npm run check` now includes the new SDK safety tests.

## Security and compatibility decisions

- Existing Numen router/factory addresses are retained. No address is silently replaced.
- Existing WNUMN and TSC wrapped-native contract references remain legacy-only metadata; new native-asset helpers never route native assets through ERC-20 approval.
- TSC legacy writes remain disabled pending live bytecode and ABI verification.
- IBVM remains disabled until the owner confirms the correct mainnet chain ID and the WTMR address is verified there.
- Universal writes remain disabled because universal contracts have not yet been deployed or independently audited.
- No transaction, deployment, liquidity migration, or bridge operation was performed.

## Checks

`npm run check`: PASS

- Frontend maintenance-mode checks
- TSC ABI/config static checks
- RPC/wallet regression checks
- Source audit
- Universal SDK safety tests

`node --check` passed for both new frontend modules and the Numen router audit script.

Not run:
- Solidity compilation (Hardhat dependencies unavailable in this environment)
- Live RPC code verification (network DNS access unavailable in this environment)
- Mainnet fork simulations
- End-to-end wallet tests
- Independent security audit

## Known architectural blocker

`DEXPair.sol` treats both assets as ERC-20 contracts and obtains balances through `IERC20(token).balanceOf`. It is not a generic native-asset AMM pair. A native TC/IBVM implementation cannot be achieved safely by only changing frontend metadata. It requires a separately designed native settlement/accounting adapter and matching pair/router contracts, with chain-specific testing. The current Numen native precompile behavior is chain-specific and must not be copied blindly to TSC or IBVM.

## Next stage

1. Verify deployed TSC factory/router/pair bytecode and interfaces.
2. Complete Numen router runtime audit with a reachable mainnet RPC.
3. Design and implement a native settlement pair per chain semantics, without wrapping.
4. Implement universal factory/router only after the native accounting model is testable.
5. Add local Solidity tests and fork tests once Hardhat dependencies and reliable RPC endpoints are available.
