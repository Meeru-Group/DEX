# V11 Router + Candle Chart Fix

## Pinned router
The DEX frontend and mainnet verification script are pinned to the existing router requested for this release:
`0x9159bd24e85f9ab149dcebd6008734ee61d40ba5`

The router is accepted only when live code exists and its constructor-bound values match the configured Factory, native NUMN precompile, WNUMN and fee recipient. No compiler/artifact runtime-bytecode hash is used as a deployment gate.

## Price charts
The Prices screen uses real Native NUMN pair reserves and Pair `Sync` events. OHLC candles are aggregated from on-chain events over 1H, 6H and 24H windows. No random/simulated price series are generated.

Numen Mainnet is chain ID 32026 and native NUMN is exposed as ERC20 address `0x0000000000000000000000000000000000000802`.
