# TSC liquidity integration

## Included in this build
- Same-page TSC Mainnet wallet detection (Chain ID 330844); no automatic wallet switching.
- Runtime checks for Factory, WrappedTC and Router deployed bytecode hashes.
- Runtime Router state checks: factory(), wtc(), feeRecipient().
- TSC TC/token pair lookup and creation through createNativePair().
- ERC-20 approval to the TSC Router.
- Add liquidity through addLiquidityTC() with native TC value.
- LP token balance display and LP approval.
- Remove liquidity through removeLiquidityTC().
- TSC pair list and reserve display for TC/token pairs.

## Explicit scope
- This phase implements native TC + one ERC-20 token liquidity pairs.
- Token/token liquidity UI is not yet implemented.
- TSC swap/trade routes remain disabled; direct-pair-only is not a bridge.
- Numen logic remains the existing implementation.

## Runtime safety
TSC write controls remain disabled unless:
1. Chain ID is 330844.
2. Router, Factory and WrappedTC bytecode are present.
3. Each runtime code hash matches DEPLOYMENT-TSC.json.
4. Router factory(), wtc() and feeRecipient() match the manifest.
5. Wallet-connected preflight simulations succeed.

## Before production
- Independently verify the deployment manifest and source on TSCScan.
- Test pair creation, approvals, deposits, withdrawals and LP accounting on a test wallet with small amounts.
- Audit Solidity and frontend transaction paths.
- Verify RPC reliability and explorer transaction links.
- Do not treat this ZIP as an independent audit or a live production deployment.
