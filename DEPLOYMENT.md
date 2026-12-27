# Deployment Preparation

## Authorization

Deployment is disabled. No deployment, transaction, liquidity migration or approval was performed for this build. Do not run deployment scripts until the owner explicitly authorizes a specific chain, contract, constructor arguments and deployment transaction.

## Before any deployment

- Resolve the Numen router address conflict using authoritative deployment receipts and live router/factory getter reads. Do not select an address automatically.
- Verify TSC deployment bytecode and interfaces; replace the legacy wrapped-TC route only through a separately reviewed native-settlement architecture and new authorized deployment.
- Confirm IBVM mainnet chain identity, RPC, native asset and WTMR code without silently changing the requested chain ID.
- Produce reproducible compiler settings, source hashes, constructor arguments and deployment manifests.
- Use a multisig-controlled admin, verify the deployment on-chain and publish the exact transaction and code verification evidence.
- Run post-deployment smoke tests and independent security review before enabling any UI write gate.

## Available commands

```bash
npm install
npm run check
npm run compile
```

`npm run deploy` and `npm run deploy-native` are retained legacy scripts. They are not approved by this package's deployment policy. Do not execute them without explicit authorization.
