# Numen Swap Investigation — 2026-12-22

## What was changed in this package

- Improved the Numen transaction preflight diagnostics in `frontend/app.js`.
- `eth_call` simulation failures and `eth_estimateGas` failures now report different stages and include available revert data. This prevents the UI from presenting two materially different RPC failures as one generic failure.
- No router address, factory address, fee, token balance, pair, or deployed contract was changed.

## Static checks performed

- `node --check frontend/app.js` — passed.
- `node scripts/check-frontend.js` — passed.
- `node scripts/check-tsc-frontend-abi.js` — passed.

## Mainnet facts cross-checked

Numen's current developer network page lists chain ID `32026`, RPC `https://rpc.numen-network.org`, native symbol `NUMN`, 18 decimals, and native ERC-20 precompile `0x0000000000000000000000000000000000000802`.

Numen's published release notes state that the EVM moved from Frontier to `pallet-revive`; the native token ERC-20 at `0x0802` is served by a pallet-revive precompile behind a proxy contract. This runtime transition is important when assessing older contracts and RPC behavior.

## Important unresolved production checks

This package is **not certified as a complete mainnet fix**. The environment did not provide a usable live JSON-RPC call or a failed swap transaction hash. Therefore the following cannot honestly be marked passed:

1. Router bytecode exists at `0x9159bd24e85f9ab149dcebd6008734ee61d40ba5` and matches the intended router implementation.
2. Router immutable/state getters match the intended factory, native precompile, WNUMN and fee recipient.
3. The factory returns the intended pair and the pair balances/reserves match actual token balances.
4. Native NUMN transfers into the pair and the `0x0802` precompile balance view stay consistent under the current pallet-revive runtime.
5. Buy and sell swap transactions complete on mainnet with actual wallet signatures and receipts.

The deployment manifests contain historical router addresses. Do not automatically switch to another address: verify code and constructor state first. A source-code address is not proof of a valid deployment.

## Safe next step

Use the improved diagnostics to attempt a small-value swap only after verifying the router and pool. If it fails, capture the full error text. If a transaction was broadcast, capture its hash. That evidence is required to identify whether the failing layer is router code, pair state, native NUMN handling, token behavior, or RPC simulation.
