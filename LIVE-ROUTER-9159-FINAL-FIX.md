# Live Numen DEX V10 Fix

## Immediate liquidity fix

The frontend remains pinned to router `0x9159bd24e85f9ab149dcebd6008734ee61d40ba5`.

Numen official developer documentation states that native NUMN is an ERC-20-compatible precompile at `0x0000000000000000000000000000000000000802` and that contracts move the coin through that precompile. The V10 frontend therefore does the following for Native NUMN liquidity:

1. Verify the real factory pair and its token addresses.
2. Check the wallet's native NUMN precompile balance and EVM balance.
3. Check the real token balance.
4. Test the native NUMN precompile transfer and token transfer before broadcast.
5. Try the configured router first.
6. If the router's payable `addLiquidityNUMN` preflight reverts, automatically use the real on-chain pair fallback: transfer the ERC-20 token to the pair, transfer native NUMN through `0x...0802`, then call the pair's real `mint()` function.
7. Every broadcast transaction is gas-simulated first and its receipt status is checked.

No fake balances, fake prices, mock transactions, or synthetic price data are introduced.

Numen mainnet constants: RPC `https://rpc.numen-network.org`, chain ID `32026`, NUMN 18 decimals.

Live on-chain verification cannot be performed from this build environment when the public RPC/DNS is unavailable; the browser's live RPC remains authoritative.
