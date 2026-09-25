# Real Liquidity V4 Fix

No mock balances, mock pools, fake prices, or simulated transaction success are used.

Liquidity flow:
1. Validate real wallet balances and amounts.
2. Resolve the real Factory pair.
3. Approve the real router only when allowance is insufficient.
4. Run an exact live contract simulation.
5. Run live eth_estimateGas.
6. Submit the real wallet transaction only after both checks pass.
7. Wait for the real receipt and require status=1.
8. Refresh state from chain.

The UI clears stale revert/error text when liquidity inputs are edited.
Revert data is decoded when the RPC/wallet provides it. Contract failures are
not bypassed or converted into fake success.
