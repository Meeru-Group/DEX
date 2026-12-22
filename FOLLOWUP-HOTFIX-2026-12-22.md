# Follow-up hotfix — 2026-12-22

## Fixes made from the latest screenshots

1. Removed the obsolete duplicate `renderSelectedPrice()` implementation. It overrode the newer candlestick renderer and called the deleted/nonexistent `renderPriceChart()`, causing `renderPriceChart is not defined`.
2. `renderTscPoolList()` now reads pair contracts using its dedicated TSC `readProvider`, not the global wallet provider (which may still be connected to Numen). This was a concrete cross-chain provider mix-up.
3. Set the canonical TSC mainnet RPC `https://mainnet-rpc.tscscan.com` as primary and retained `https://330844.rpc.thirdweb.com` as fallback.
4. Replaced the misleading Numen sell diagnostic. Its old S1 transferFrom and S2/S3 pair.swap tests were separate `eth_call`s; state changes made by one `eth_call` are not persisted into the next. Therefore standalone S2/S3 `NO_INPUT` was expected and did not establish the cause of the actual router failure. The new diagnostic reports pair reserves/balances/allowance and explicitly identifies the required sequential router simulation.

## Not claimed as verified

This source patch does not prove the deployed TSC factory/router/pair contracts are correct, does not deploy a new router, and does not prove a successful mainnet swap. Those require live RPC reads and a successful `staticCall`/transaction receipt against the exact deployed addresses. Do not represent a failed RPC read as zero pools.
