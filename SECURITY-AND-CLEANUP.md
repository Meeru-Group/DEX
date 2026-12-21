# Security and cleanup guide

## Wallet behavior
- Wallet connect remains enabled.
- The app no longer invokes wallet_switchEthereumChain or wallet_addEthereumChain.
- Users manually select the network in their wallet.
- Numen write actions are blocked unless the wallet is on the configured Numen chain.
- TSC is detected as read-only; TSC write transactions remain disabled pending independent live bytecode/router-state verification.

## Removed obsolete standalone-page files
- frontend/tsc.html
- frontend/tsc-dex.js

The main app uses frontend/index.html and frontend/app.js. TSC contract sources,
artifacts, deployment metadata and the TSC chain config are retained.

## Never delete these
- contacts/ and tsc-contracts/contracts/ (Solidity source)
- tsc-contracts/artifacts/ (compiled ABI/bytecode)
- frontend/app.js, frontend/config.js, frontend/index.html
- Hardhat config and deployment manifests

## Keep these out of Git and uploads
.env, private keys, seed phrases, mnemonics, keystores, wallet backups and cloud
credentials. If a secret was exposed, rotate it and move funds to a new wallet;
deleting the file does not undo exposure.

## Production hardening checklist
1. HTTPS only.
2. Hosting response headers: Content-Security-Policy, Strict-Transport-Security,
   X-Content-Type-Options: nosniff, Referrer-Policy and restrictive
   Permissions-Policy.
3. Audit/pin dependencies; run npm audit and keep critical dependencies updated.
4. Verify deployed bytecode hashes, chain IDs and router constructor/state on live RPC.
5. Simulate transactions and enforce recipient, amount, deadline and slippage checks.
6. Never request seed phrases or private keys in the website.
7. Independent smart-contract and frontend security audit before mainnet launch.

This package has not been penetration-tested or independently audited.
