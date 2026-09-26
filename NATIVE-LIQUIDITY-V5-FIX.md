# Native NUMN Liquidity V5 Fix

## Root cause addressed

The native NUMN liquidity path previously sent `msg.value` to the router and then called the Numen `0x...0802` ERC-20 precompile from inside the router to move the same amount to the pair. That adds an unnecessary intermediate native-balance transfer during the exact `eth_call`/gas-preflight path used by the mobile DEX.

Numen exposes NUMN as an ERC-20-compatible precompile backed by the runtime native balance pallet. The router now forwards native NUMN directly to the native pair using an EVM value transfer, and the pair explicitly accepts native value. `DEXPair.mint()` then reads the pair's NUMN balance through the `0x...0802` precompile.

## Deployment safety

This change modifies deployed bytecode. The deployment workflow therefore compares the live router runtime bytecode hash with the locally compiled router before deciding to reuse it. The previously deployed router will not be silently reused. A new verified router must be deployed once.

## Frontend safety

The frontend now verifies the router runtime hash from the deployment manifest before enabling transaction paths. A stale/old router remains read-only.

## Liquidity preflight

Before a real liquidity transaction, the frontend checks:

1. Native NUMN wallet balance.
2. ERC-20 token balance.
3. Router token allowance.
4. Pair contract code and token ordering.
5. Independent `transferFrom` simulation for the ERC-20 leg.
6. Full `addLiquidityNUMN` simulation with the real `msg.value`.

Revert payloads are decoded so failures such as `NUMN_VALUE_TRANSFER`, `PAIR`, `TOKEN_ZERO`, `LIQUIDITY_MIN`, or an ERC-20 revert are shown instead of the generic `Contract execution reverted` message.

## External verification

Numen's official developer documentation states that mainnet uses chain ID 32026 and exposes native NUMN through the ERC-20-compatible precompile at `0x0000000000000000000000000000000000000802`. The Numen source implementation shows that `transfer` and `transferFrom` operate on the runtime native balance currency.
