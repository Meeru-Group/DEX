# Live Pair + Router Verification Fix — 2026-09-26

## Root cause found
The explorer address page showing `Transactions: 0` is not sufficient to declare a pair invalid. The DEX pair is created by the Factory, so the pair address itself may have no direct EVM transaction list entry.

The frontend previously trusted the Factory pair address and could retain a cached address through an RPC read hiccup. It also did not independently verify that the configured router matched the expected Factory/native NUMN/WNUMN/fee recipient before allowing writes.

## Fix
- Verify the configured router has bytecode on Numen Mainnet.
- Verify router constructor state: Factory, native NUMN precompile, WNUMN and fee recipient.
- Verify every native NUMN pair returned by the Factory has bytecode.
- Verify pair `token0()`/`token1()` are exactly native NUMN + requested ERC-20.
- Remove stale cached pairs when verification fails.
- Verify the pair again after confirmed pair creation and before Add Liquidity.
- Keep the UI read-only instead of sending a transaction when router/pair verification fails.
- No mock reserves, balances, LP tokens or transactions are introduced.

## Current deployment record in this package
Router: `0xFD7323Fa4d5434Db5b110F3e0a6eb79971A41a7C`
Deployment tx: `0x8c57a5e8f0184ed8677520ebc7012a1d7fd5af13fafe8ede2bab7c58cb95862f`
Deployment block: `107102`

The deployment manifest is a project record produced by the deployment script; independent live RPC verification must still succeed in the browser before writes are enabled.
