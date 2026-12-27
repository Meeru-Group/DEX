# Security Policy and Threat Model

## Current security posture

All new universal writes, legacy writes pending verification, bridge transfers and deployments are disabled. The maintenance page is intentional. This repository has not been independently audited.

## Threats requiring controls

- Wrong-chain or malicious RPC responses.
- Router/factory address mismatch or stale deployment metadata.
- Native/precompile behavior differing from ordinary EVM semantics.
- Reentrancy during token/native settlement.
- Fee-on-transfer, rebasing or malicious ERC-20 behavior.
- Incorrect decimals, token metadata spoofing and malicious token logos.
- Stale reserves, manipulated quotes and insufficient slippage bounds.
- Wallet chain changes between preflight and signing.
- Replay, forged messages and validator compromise in any future bridge.
- Compromised deployer keys and unauthorized parameter changes.

## Required controls before writes

1. Verify chain ID from independent trusted sources and the connected RPC.
2. Verify runtime code at router, factory, pair and token addresses.
3. Read router factory getter and confirm it matches the configured factory.
4. Verify deployed source/ABI and constructor immutables where available.
5. Test native sends and receives on a chain fork or controlled test environment that accurately models the mainnet precompile.
6. Add explicit minimum-output, deadline, balance/allowance and gas checks.
7. Use reentrancy protection and safe token-transfer handling.
8. Require multisig ownership and documented emergency response for new deployments.
9. Run unit, integration, fuzz, invariant, static-analysis and independent audit reviews.

A runtime-code-presence check is not a security audit and does not prove native settlement correctness. Do not enable writes based on bytecode presence alone.
