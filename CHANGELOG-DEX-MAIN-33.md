# DEX-main (33) — Numen/TSC RPC Isolation and CI Audit Repair

## Executive summary

This release addresses the concrete GitHub Actions failure in the supplied screenshot and fixes several cross-network read-provider mistakes found in `DEX-main (31)`. It does not claim that either mainnet is now continuously reachable or that a live swap/liquidity transaction has succeeded.

## Confirmed root causes

### 1. GitHub Actions `source-audit.js` failure

The CI audit required the literal source string `provider.estimateGas(simulationTx)`. The actual gas helper calls `simulationProvider.estimateGas(simulationTx)` because it must estimate against the explicitly selected public RPC provider. The old audit therefore rejected the correct implementation due to a stale literal assertion.

**Fix:** Update the source audit to assert the real selected-provider gas estimate and additional safety invariants. Add the audit to the aggregate npm check script.

### 2. Mixed Numen and TSC RPC reads

The frontend used one global `provider` variable for multiple roles:
- an initial public Numen JSON-RPC reader;
- later, the wallet's injected `BrowserProvider`;
- and several TSC operations that could accidentally read through the wallet's currently selected network.

The code also had a separate synchronous `pickerProvider()` path that built providers without first performing the explicit endpoint chain-ID and health checks in `getRpcProvider()`. That undermined the validated manager.

**Fixes:**
- Removed the unvalidated `pickerProvider()` factory and moved network-selected read paths to `await getRpcProvider(network)`.
- Numen pair lookup, pair verification, pool detail/list, pool overview, token metadata, balance validation, liquidity planning, native-precompile preflight, swap quote and diagnostics now use the validated Numen reader.
- TSC pool discovery, token metadata, balance/allowance reads, swap quote and liquidity simulations use the validated TSC reader.
- TSC router/factory helpers no longer silently create a default reader. Callers must pass an explicit reader or signer.
- TSC swap metadata no longer uses the Numen-bound `tokenMeta()` helper.
- Numen `executeSwap()` now creates its own explicit validated `readProvider`; the prior code referenced `readProvider` without defining it in that function.
- Removed a health-check fallback path that instantiated a TSC provider and read its block height without validating `eth_chainId`.

### 3. Gas estimation was coupled to Numen assumptions

`realSafeGasLimit()` used a fixed 8,000,000 gas ceiling and emitted Numen-specific error text even when called for TSC. It also defaulted to the global wallet provider, which could be on the wrong network or using a failing wallet RPC.

**Fixes:**
- Gas simulation and `eth_estimateGas` default to the chain-selected validated public RPC manager.
- TSC call sites pass the validated TSC reader explicitly.
- The safety ceiling is derived from the latest block's actual `gasLimit`, with a 90% transaction ceiling.
- Gas probe ceilings are derived from that live block limit rather than hard-coded Numen values.
- If the latest block gas limit cannot be read, or the estimate plus headroom exceeds the safe ceiling, the transaction is blocked rather than guessed.
- Numen router trace diagnostics now reuse the validated Numen reader.

### 4. TSC Add Liquidity / Swap read-vs-write separation

**Fixes:**
- TSC Add Liquidity uses a public validated TSC reader for token allowance, token balance, pair data, `addLiquidityTC.staticCall`, and gas estimation.
- Wallet signer remains responsible only for actual approval and transaction submission.
- TSC swap uses the TSC reader for metadata, native/token balances, pair lookup, quote, allowance and static-call preflight.
- The TSC health check no longer silently substitutes a separately constructed, unvalidated provider after manager failure.

## Files changed

- `frontend/app.js`
- `scripts/source-audit.js`
- `scripts/check-rpc-wallet-regressions.js`
- `package.json`
- `.github/workflows/solidity-check.yml`

## Network configuration retained

### Numen Mainnet
- Chain ID: `32026`
- RPC: `https://rpc.numen-network.org`
- Native NUMN ERC-20-compatible precompile: `0x0000000000000000000000000000000000000802`
- Factory, router, WNUMN and fee recipient addresses preserved exactly as supplied/configured in the input project.

### TSC Mainnet
- Chain ID: `330844`
- Primary RPC: `https://mainnet-rpc.tscscan.com`
- Configured fallback: `https://330844.rpc.thirdweb.com`
- Factory, WrappedTC and router addresses preserved exactly as supplied/configured in the input project.

## Important fallback limitation

The current source does not have a second independently documented Numen HTTP JSON-RPC endpoint. Official Numen developer materials list the HTTP endpoint `https://rpc.numen-network.org` and a WebSocket endpoint `wss://rpc.numen-network.org`, but these are two transports to the same service, not independent RPC operators. This release does not invent or label an unverified third-party Numen endpoint as a trusted fallback. If an independent Numen HTTP fallback is supplied and verified to return chain ID 32026, it can be added to the endpoint list.

TSC has its configured primary and Thirdweb fallback. Each configured endpoint is checked against the expected chain ID and block-height health before it enters the fallback manager.

## Verification performed in this environment

Passed:
- `node --check` on all 11 JavaScript files.
- JSON parse validation on all 10 JSON files.
- `node scripts/check-frontend.js`.
- `node scripts/check-tsc-frontend-abi.js`.
- `node scripts/check-rpc-wallet-regressions.js`.
- `node scripts/source-audit.js`.
- ZIP integrity check.

Not run:
- `npm install` did not complete in this environment because dependency installation timed out.
- `npx hardhat compile` was therefore not run.
- No live JSON-RPC endpoint health test was performed from this environment.
- No deployed website browser test was performed.
- No live Numen swap or TSC pair/approval/add-liquidity transaction was signed or broadcast.

## Deployment / transaction safety

- No contract address was replaced.
- No transaction was submitted.
- No transaction success is claimed.
- Numen's configured router remains subject to the existing deployment-manifest warning: `DEPLOYMENT-NATIVE-WNUMN-ROUTER.json` still has an empty `nativeWnumNRouter` and `awaiting-v3-deployment` status, while frontend config names the 0x9159... router. This release does not certify that router's deployment or runtime compatibility.
- The Numen full-router swap failure and TSC live RPC error still require a live endpoint test and, where calls revert, a transaction trace or reproducible `eth_call` to determine any remaining on-chain cause.
