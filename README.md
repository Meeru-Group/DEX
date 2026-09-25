# WTMR DEX — Numen Mainnet

Real on-chain DEX frontend and custom AMM contracts for Numen Mainnet.

## Current mainnet configuration

- Network: Numen Mainnet
- Chain ID: `32026`
- RPC: `https://rpc.numen-network.org`
- Explorer: `https://explorer.numen-network.org`
- Native NUMN ERC-20 interface: `0x0000000000000000000000000000000000000802`
- Factory: `0x1125b46b31122cf5b99dfeb4575022df5b0f89b8`
- WNUMN: `0x2c1be029955c71e07064fdba793609d719b218ce`
- Current dual Native NUMN/WNUMN Router: `0x9159bd24e85f9ab149dcebd6008734ee61d40ba5`
- Current router deployment TX: `0xe149cc22981156bb2df786235b00024e503bf365691eeefb4c177691376d5aaa`
- Current router deployment block: `101794`
- Router code size reported by the deployment verification script: `8643` bytes
- Fee recipient: `0x0db8300836bd652c361c4158a8e69167cf33571f`
- Platform fee: `0.05%` (5 BPS)
- AMM fee: `0.30%` (30 BPS)

The current router was deployed with four constructor arguments: factory, native NUMN precompile, WNUMN, and fee recipient. The deployment output also read those four values back from the deployed contract and matched the configured addresses.

## Frontend behavior

The frontend is deliberately real-data-only:

- read-only pool data comes from Numen RPC;
- wallet writes are signed by the connected wallet;
- pool creation uses the canonical Factory `createPair(nativeNUMN, token)` call;
- the actual `PairCreated` event is parsed from the confirmed receipt;
- the pair address is never generated or guessed;
- liquidity is never submitted until a real pair exists;
- liquidity uses the current dual router;
- swaps use the current dual router;
- balances, reserves, LP balances and quotes are read from contracts;
- a router configuration mismatch causes the UI to fail closed instead of showing data from an unverified router.

## WTMR

WTMR supplied for the current integration:

`0xA1795B3C6f74866C7Def1Df390F9E2e403DCA2e9`

The frontend does not hard-code a WTMR balance, price, pool, LP position or transaction result.

## Legacy deployments

The repository previously contained a single-native router at:

`0x6b1f4f97dca2909cac79564f7a9625c6427676db`

and an older WNUMN router at:

`0x2c8e3027508EFd1eb7D753E0Aa26bD952Ea3960`

Those are historical deployments only. The current frontend configuration does not use them.

## Security note

The AMM/factory/router code is custom code and has not been independently audited. The package does not claim production safety. Use controlled amounts and perform end-to-end testing before meaningful liquidity.
