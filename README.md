# WTMR DEX — Numen Mainnet

Real on-chain DEX frontend and AMM project for Numen Mainnet.

## Mainnet configuration

- Network: Numen Mainnet
- Chain ID: `32026`
- RPC: `https://rpc.numen-network.org`
- Native NUMN ERC-20 precompile: `0x0000000000000000000000000000000000000802`
- Factory: `0x1125b46b31122cf5b99dfeb4575022df5b0f89b8`
- Dual Native/WNUMN Router configured by this package:
  `0x9159bd24e85f9ab149dcebd6008734ee61d40ba5`
- WNUMN configured by this package:
  `0x2c1BE029955c71E07064Fdba793609D719B218CE`
- Fee recipient:
  `0x0db8300836bd652c361c4158a8e69167cf33571f`

The router address above is taken from the project's deployment manifest. The package does **not** claim an independent third-party verification of that address.

## What was fixed in this revision

### Gas / wallet safety
- Every write transaction is preflighted with `eth_estimateGas`.
- A 12% gas buffer plus a small fixed margin is applied.
- Gas requests above `4,000,000` are blocked.
- The current RPC-reported legacy gas price is required and pinned.
- Estimated total fee above `3 NUMN` is blocked before wallet confirmation.
- This prevents the DEX from forwarding an obviously excessive gas request such as the `18.06 NUMN` prompt shown in the supplied screenshot.
- The transaction is **not** broadcast when the safety checks fail.

### Router / deployment mismatch
- Frontend ABI uses the dual-router interface:
  `createNativePair`, `getNativePair`, `createWNUMNPair`, `getWNUMNPair`, native/WNUMN swaps and liquidity methods.
- Wallet connection now verifies Factory and Router bytecode exists.
- The live Router's `factory`, `nativeNUMN`, `wnumN`, and `feeRecipient` values are checked against frontend configuration before writes.
- The repository Solidity reference source and deployment script were updated to the same dual Native NUMN + WNUMN interface.

### Pools / liquidity
- Real `PairCreated` receipt parsing.
- Factory fallback read after confirmed receipt.
- Pair state is refreshed after the confirmed block.
- Add liquidity never sends a transaction when the pair is missing.
- Add liquidity performs an exact on-chain `staticCall` before signing.
- Remove liquidity checks real LP balance/allowance and performs a static precheck.
- Pool reads validate that the returned pair actually contains the requested token.
- No fake balances, reserves, pools, prices, or transaction hashes.

### Error handling
Common on-chain errors are translated into actionable messages such as:
- missing pair
- insufficient liquidity
- slippage
- expired deadline
- token/LP allowance failure
- insufficient NUMN
- gas-estimation failure

## Important deployment note

The frontend can only use the behavior implemented by the contract already deployed at the configured router address. Updating Solidity source files does **not** modify an already deployed contract.

The dual-router Solidity source in `contacts/NumenNativeRouter.sol` is the repository reference implementation. Running the deployment script creates a **new** router; it does not replace the existing address automatically.

Do not change `frontend/config.js` to a new router address until the new deployment transaction has actually succeeded and the address has been independently checked on-chain.

## Security

These are custom AMM/router contracts and are not independently audited. Use controlled amounts and complete end-to-end testing before meaningful liquidity.
