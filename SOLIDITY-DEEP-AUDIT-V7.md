# Solidity Deep Audit / Real-Only Fix v7

This repository contains only real on-chain logic. No mock balances, fake pools,
fake prices, simulated transaction receipts, or hard-coded successful states are
used by the production frontend or router.

## Findings fixed

### CRITICAL — WNUMN liquidity amount bug
`addLiquidityWNUMN` previously used the same `tokenAmount` for both WNUMN and the
ERC-20 token. The corrected function takes independent `wnumNAmount` and
`tokenAmount` values and measures the actual received balances before minting LP.

### HIGH — gas simulation could omit `from`
The frontend used `provider.call(populated)` / `estimateGas(populated)` without
explicitly setting the connected wallet as `from`. Some EVM RPC implementations
can then simulate a transfer/allowance call from the wrong address. The fixed
frontend always supplies `from: user` for exact simulation and gas estimation.

### HIGH — router/pair identity
The router now verifies that a discovered pair's `token0/token1` exactly match the
assets expected by the selected operation.

### HIGH — nested reentrancy guard
WNUMN-to-token routing no longer calls another `nonReentrant` external/public
entry point. Shared logic is internal, so the guard is entered exactly once.

### MEDIUM — fee-on-transfer input accounting
For token input swap paths, the router measures the actual amount received by the
pair before calculating output. This prevents quoting an amount that the pair
did not actually receive.

### MEDIUM — zero-net-after-fee
Swap paths reject a zero net input after the platform fee is calculated.

### MEDIUM — constructor validation
The router requires non-zero constructor addresses, distinct native/WNUMN
assets, and contract code at the factory and WNUMN addresses.

### MEDIUM — deployment/frontend consistency
The frontend no longer contains an unverified router address. The deployment
script writes the router address into `frontend/config.js` only after a real
deployment receipt and constructor-state checks succeed.

## Numen-specific design

Numen Mainnet documents:
- Chain ID: 32026
- RPC: https://rpc.numen-network.org
- Native NUMN: 18 decimals
- Native NUMN ERC-20-compatible interface: 0x0000000000000000000000000000000000000802

The native liquidity/swap path uses that documented native NUMN interface. It
does not fabricate or maintain a second fake native balance.

## Review limitations

This is a source-level security review and consistency fix, not a formal audit.
The package intentionally does not claim that the contracts are audited.

Hardhat/OpenZeppelin dependencies must be installed and the Solidity compiler
must successfully compile the exact source before deployment. A failed compile
must block deployment.

Before mainnet deployment:
1. `npm install`
2. `npx hardhat compile`
3. inspect compiler output
4. deploy with `scripts/deploy-native-router.js`
5. verify constructor state and bytecode
6. use the resulting real router address in the frontend
7. test with controlled real amounts on mainnet

Never bypass a reverted live precheck.
### V11 compile fix (Solidity 0.8.24 stack depth)
- `NumenNativeRouter.sol` hit `Stack too deep` at `SwapTokenForToken` emission under the legacy code generator.
- Hardhat is now configured for Solidity `0.8.24` with optimizer (`runs: 200`) and `viaIR: true`, which uses Solidity's IR pipeline/stack-limit handling instead of relying on the legacy stack allocator.
- The event ABI was preserved; no mock state, balances, pools, or transactions were introduced.
- GitHub Actions remains the authoritative clean-environment compile check; local dependency installation in this environment timed out, so no local compile success is claimed.
