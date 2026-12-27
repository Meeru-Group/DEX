# WTMR Universal Multi-Chain DEX

This repository is a **fail-closed migration workspace**, not a production-enabled three-chain DEX. It retains the legacy Numen and TSC code and introduces a read-only chain SDK foundation. Trading, new deployments and bridge transfers remain disabled until the blockers in `TESTING-REPORT.md` and `NETWORK-CONFIGURATION.md` are resolved.

## Current network posture

| Network | Configured identity | Existing deployments | Trading |
|---|---|---|---|
| Numen Mainnet | Chain ID `32026` | Existing router/factory addresses retained; router runtime and native settlement still require independent verification | Disabled |
| TSC Mainnet | Chain ID `330844` | Legacy factory/router retained; legacy router uses WrappedTC | Disabled |
| IBVM Mainnet | Owner-requested ID `2107` retained as a request only | WTMR address retained; RPC, native asset and DEX deployments not verified | Disabled |

No address is silently changed. IBVM is not switched to candidate chain ID `2105`. Native NUMN/TC/IBVM are not automatically wrapped. Existing legacy wrapped-token contracts are metadata/reference only.

## Requirements

- Node.js 20+ (tested with Node 22)
- npm
- Network access to install the pinned/ranged development dependencies

## Install and checks

```bash
npm install
npm run check
```

`npm run check` runs the static frontend, TSC ABI, wallet/RPC regression, source-audit and universal SDK checks. It does not deploy contracts or submit transactions.

## Local maintenance site

Serve the `frontend` directory with any static HTTP server. The `index.html` page intentionally remains in maintenance mode and does not load the old trading application.

```bash
npx serve frontend
```

## Solidity

```bash
npm run compile
```

Solidity compilation requires the Hardhat dependencies. It was not possible to complete dependency installation in the build environment, so compilation is not claimed as passed. Do not run either deployment script without a separate explicit deployment authorization and a reviewed deployment plan.

## Architecture and controls

- `ARCHITECTURE.md` — system boundaries and chain-specific adapters.
- `NETWORK-CONFIGURATION.md` — exact configured identities and blockers.
- `SECURITY.md` — threat model and security gates.
- `DEPLOYMENT.md` — deployment preparation; deployment disabled.
- `BRIDGE-ARCHITECTURE.md` — provider-neutral bridge boundary; transfers disabled.
- `API-DOCUMENTATION.md` and `SDK-DOCUMENTATION.md` — read-only SDK interface.
- `TESTING-REPORT.md` — actual checks run and outstanding validation.

## Important

This source has not received an independent security audit. A green static check is not evidence that a contract is safe, deployed, or compatible with a chain's native-asset implementation. Never use meaningful funds based only on this repository.
