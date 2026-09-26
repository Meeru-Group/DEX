# Live Router 0x9159 Final Fix

## Pinned live router

`0x9159bd24e85f9ab149dcebd6008734ee61d40ba5`

The frontend, verification script, deployment workflow, and deployment manifest are aligned to this router. No replacement router is automatically deployed while `PIN_EXISTING_ROUTER=true`.

## Numen mainnet constants

- Chain ID: `32026`
- RPC: `https://rpc.numen-network.org`
- Factory: `0x1125b46b31122cf5b99dfeb4575022df5b0f89b8`
- Native NUMN ERC-20 precompile: `0x0000000000000000000000000000000000000802`
- WNUMN: `0x2c1BE029955c71E07064Fdba793609D719B218CE`
- Fee recipient: `0x0db8300836bd652c361c4158a8e69167cf33571f`

## Transaction safety

1. The router is verified for live bytecode and constructor-bound addresses before write operations.
2. Liquidity requires both NUMN and token amounts to be greater than zero.
3. The EVM native NUMN balance is checked because `addLiquidityNUMN` is payable and consumes `msg.value`.
4. Token balance and allowance are checked before liquidity.
5. The token `transferFrom` leg is simulated.
6. The exact `addLiquidityNUMN` call is simulated before wallet confirmation.
7. Gas is estimated from the exact populated transaction with the connected wallet as `from`.
8. Swap and liquidity-removal paths use the same live simulation/gas flow.
9. Failed preflights stop before a transaction is broadcast.

## Price charts

The price page uses on-chain pool reserves and `Sync` events to build OHLC candlesticks. No random/synthetic price feed is used.

## Verification note

The build environment cannot reach the public Numen RPC due to DNS/network restrictions, so this package does not claim a live RPC transaction test. GitHub Actions and the browser perform the authoritative live-RPC verification.
