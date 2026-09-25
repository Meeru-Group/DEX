# 18.06 NUMN Gas-Fee Fix

## Screenshot diagnosis

The supplied wallet screenshot showed a transaction request from:

`https://dex.meerugroup.in`

on Numen Mainnet with a displayed network fee of:

`18.06 NUMN`

The frontend previously delegated gas estimation directly to ethers/wallet without an application-level safety policy.

## Fix

The frontend now:

1. Builds the exact contract transaction.
2. Runs `eth_estimateGas` before wallet confirmation.
3. Adds only a 12% safety buffer plus 12,000 gas.
4. Refuses estimates above 4,000,000 gas.
5. Reads the current RPC gas price when available.
6. Refuses estimated total fees above 3 NUMN.
7. Only after those checks does it open the wallet confirmation.

Therefore an abnormal gas estimate is blocked instead of being sent to the wallet.

## Important distinction

This is an application-level protection. It does not change Numen protocol gas pricing, and it cannot control how a wallet displays a transaction after the transaction request has been created.

If a wallet still shows an excessive amount, do not confirm it. The DEX status area should be checked first.

## No fake fee

The DEX does not replace the fee with a hardcoded fake amount. It uses the RPC estimate and current fee data, then applies safety limits.
