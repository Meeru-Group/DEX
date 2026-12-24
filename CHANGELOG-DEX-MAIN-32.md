# DEX-main (32) — TSC Pools / Liquidity RPC Fix

## Screenshot issue addressed

The TSC Pools screen could report `rpc error` while still rendering the generic “No TSC TC/token pools yet” state. A failed RPC read is not evidence that the factory contains zero pairs.

## Root cause found in source

The TSC pool overview/list path used `tscReadProvider()` / `pickerProvider("tsc")` directly. That provider factory created a primary/fallback provider but did not run the explicit `eth_chainId` + block-height health validation performed by `getRpcProvider("tsc")`. Consequently, the main Pools page could bypass the project's validated RPC manager even though other TSC liquidity operations already used it.

The TSC list renderer also lacked an outer error handler. A failure at `allPairsLength()` or during factory discovery could leave the list in an unhelpful state; the empty-list rendering path did not distinguish a confirmed zero pair count from an RPC failure.

## Changes

1. **TSC Pools overview**
   - `refreshPoolOverview()` now obtains the reader through `getRpcProvider("tsc")`.
   - Factory `allPairsLength()` is read through the chain-ID-validated RPC manager.
   - The displayed count is no longer presented as a successful result when the factory read fails.

2. **TSC pool list**
   - `renderTscPoolList()` now uses the validated TSC RPC manager.
   - Reads the most recent 50 pair indices, in bounded batches.
   - Handles individual unreadable pair entries without aborting the entire list.
   - Validates pair addresses before querying pair contracts.
   - Distinguishes three states: confirmed zero pairs, pairs found but none displayable, and RPC/factory discovery failure.
   - RPC failures explicitly say that the result is not proof that no pools exist.

3. **TSC pair discovery and pool details**
   - `tscGetPair()` and `tscReadPool()` now default to the validated TSC reader when no reader is supplied.
   - TSC price rows, token discovery, token selection, wallet balance reads and LP balance reads use the validated reader in their TSC paths.

4. **TSC remove-liquidity reads**
   - Pair lookup and removal-minimum calculations now use the validated TSC reader rather than the global wallet provider. This avoids accidentally reading TSC pair state through a wallet still connected to Numen.

5. **Regression checks**
   - Added static checks that the TSC Pools renderer uses `getRpcProvider("tsc")`.
   - Added checks that RPC failures cannot silently be represented as a confirmed empty pool list.
   - Added checks that TSC pair lookup defaults to the validated RPC manager.

## Preserved

- Numen chain configuration and contract addresses.
- TSC chain ID `330844`.
- TSC primary RPC `https://mainnet-rpc.tscscan.com`.
- TSC fallback RPC `https://330844.rpc.thirdweb.com`.
- TSC factory `0x20bb7aD9637e31f19aBbb28E3D5a214B9B164Db1`.
- TSC WrappedTC `0x3d072d68bAeC66f4C99646e5C14E9abcBDE2c097`.
- TSC router `0xCbD247Aa8F060ed8c612159B6f1713Eae59ad1F4`.
- Existing UI structure, supported networks, and contract ABIs.

## Verification performed

- `node --check frontend/app.js` — passed.
- `npm run check:frontend` — passed.
- `npm run check:tsc-abi` — passed.
- `npm run check:rpc-wallet` — passed.
- `npm run check` — passed.
- ZIP integrity check — passed after packaging.

## Not verified / requires live mainnet testing

- A live TSC RPC call from the deployed website was not performed in this source-edit session.
- The configured primary and fallback RPC endpoints were not independently certified as continuously available.
- Actual on-chain pool discovery, pair creation, token approval, add-liquidity and remove-liquidity transactions were not submitted.
- This change fixes the source-level RPC-manager bypass and misleading empty-state behavior. It does not prove that the configured TSC RPC provider is currently healthy or that deployed contracts accept a particular liquidity transaction.
