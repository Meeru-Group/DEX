# WTMR DEX — QA and Fixes

## Scope

This revision addresses the supplied mobile-wallet screenshot showing a **18.06 NUMN network-fee request** and the earlier pool/liquidity integration errors.

## Root causes found in the project

1. **Frontend/router interface mismatch**
   The frontend was using the dual-router ABI while the repository's `NumenNativeRouter.sol` was still the older single-native source. The configured deployment manifest referred to a dual router. The repository is now internally aligned to the dual interface.

2. **Unsafe automatic gas handling**
   Contract writes were sent through ethers without an application-level gas-estimate guard. A bad or abnormal RPC estimate could therefore be forwarded to the mobile wallet and produce an excessive fee prompt.

3. **Insufficient preflight validation**
   The frontend did not verify the live router's immutable configuration before writes.

4. **Pool receipt parsing**
   Pool creation relied too heavily on a later factory read. The frontend now prefers the confirmed transaction receipt and falls back to the factory.

## Gas safety implementation

For each write:

1. Populate the exact transaction.
2. Run `eth_estimateGas`.
3. Reject invalid/failed estimates.
4. Add 12% buffer + 12,000 gas.
5. Reject gas limits above 4,000,000.
6. Read and require the current RPC gas price.
7. Reject estimated total fee above 3 NUMN.
8. Only then send the transaction to the wallet.

This is intentionally a safety guard, not a claim about Numen's protocol-wide gas price.

## Wallet behavior

The DEX cannot control the wallet's UI after a transaction is handed to it. The important fix is that the DEX now refuses to hand off an obviously unsafe request.

If the wallet still displays an excessive fee after these checks, do not confirm it. Capture the DEX's displayed estimate and the wallet's Advanced Details; those values can then be compared.

## Static checks performed

- `node --check frontend/app.js` — PASS
- `node --check scripts/deploy-native-router.js` — PASS
- `node --check hardhat.config.js` — PASS
- No private key or seed phrase added.
- No mock transaction or fake balance logic added.

A Solidity compiler was not available in this build environment, so the updated Solidity reference source was not locally compiled here. Compile it with the project's Hardhat toolchain before deploying any new router.

## Mainnet caveat

This package does not claim that a new router was deployed by this build process. The existing configured router remains the address recorded in `DEPLOYMENT-NATIVE-WNUMN-ROUTER.json`.

Custom AMM/router code is not independently audited.
