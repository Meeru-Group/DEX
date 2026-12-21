# Production readiness review — Numen + TSC DEX

## Changes in this update

- Refreshed responsive frontend styling, mobile navigation, focus states, reduced-motion support, page metadata, and skip navigation.
- Hardened the three transaction/status message renderers: untrusted RPC and wallet error text is rendered as text; only HTTPS links on the configured block explorer origin are allowed.
- Added a static frontend validation command: `npm run check`.
- Added TSC Mainnet as a separate Hardhat network (`--network tsc`) using `TSC_RPC` and `TSC_DEPLOYER_PRIVATE_KEY`; the existing Numen network and deploy scripts still target `numen`.
- Filled the separate TSC example configuration from the deployment details supplied by the project owner. It remains disabled.

## Checks performed

- `node --check frontend/app.js`: PASS.
- `npm run check`: PASS (62 unique HTML IDs; 57 app DOM references; Numen chain ID 32026).
- JSON parsing for deployment manifests: PASS.

## Production blockers — do not launch with real funds yet

1. **Conflicting Numen router addresses exist in this source tree.** `frontend/config.js` currently points to `0x9159bd24e85f9ab149dcebd6008734ee61d40ba5`, while `QA-AND-FIXES.md` documents `0x6b1f4f97dca2909cac79564f7a9625c6427676db`, and `DEPLOYMENT-MAINNET.json` records `0x2c8e3027508EFd1eb7D753E0Aa26bD952Ea3960`. Do not choose one by assumption. Confirm the intended live router from the official deployment receipt and verify its bytecode and constructor-bound state on Numen RPC before updating config.
2. **TSC router integration is not enabled.** TSC addresses and chain metadata are recorded, but the TSC router ABI, constructor/state interface, pair behavior, fee behavior, and compatibility with this frontend have not been independently confirmed. The Numen frontend router ABI must not be reused for TSC without that verification.
3. **No full build or automated contract tests were run.** Hardhat is not installed in the provided workspace (`node_modules` absent). Install the locked dependencies, compile, and run unit/integration tests before deployment.
4. **No live wallet end-to-end testing was possible.** Test connect/disconnect, chain changes, account changes, approvals, swaps, pool creation, add/remove liquidity, rejected transactions, RPC outages, and mobile wallet browsers on test amounts first.
5. **Independent smart-contract security audit remains required.** Static frontend checks do not constitute an audit and cannot guarantee production safety.

## TSC network metadata (owner-provided)

- Chain ID: `330844`
- RPC: `https://330844.rpc.thirdweb.com`
- Explorer: `https://tscscan.com`
- Native currency: TTCoin (`TC`, 18 decimals)
- Factory: `0x20bb7aD9637e31f19aBbb28E3D5a214B9B164Db1`
- WrappedTC: `0x3d072d68bAeC66f4C99646e5C14E9abcBDE2c097`
- Router: `0xCbD247Aa8F060ed8c612159B6f1713Eae59ad1F4`

These values were transcribed from the supplied screenshot and deployment details; they have not been independently verified on-chain in this review.
