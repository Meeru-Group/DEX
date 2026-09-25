# Numen DEX — Pools/Liquidity Fix & QA

## Real Mainnet configuration

- Network: Numen Mainnet
- Chain ID: 32026
- Native NUMN ERC-20 interface: `0x0000000000000000000000000000000000000802`
- Factory: `0x1125b46b31122cf5b99dfeb4575022df5b0f89b8`
- Native Router: `0x6b1f4f97dca2909cac79564f7a9625c6427676db`
- Deployment TX: `0x67713c9d63d49f61472ca200ebc0132d98b21c4db201ed8c54380dcf4de1cefb`
- Deployment block: `100929`
- Deployment gas used: `1385090`

## Bugs identified and fixed

### 1. Pools / Liquidity tabs did not switch
The HTML had the three navigation buttons, but `app.js` did not register any `.navtab` click handler. Only the Swap view therefore remained active.

**Fix:** Added real tab navigation that toggles `.active` on the buttons and views and refreshes the relevant on-chain data.

### 2. App initialization could crash immediately
`app.js` referenced DOM IDs that were not present in `index.html`: `routerAddress`, `tokenSymbol`, `sellTokenSymbol`, `tokenDecimals`, and `pairAddress`.

**Fix:** Removed invalid token DOM references, added the router address element, and corrected pair rendering to use the existing pair link element.

### 3. LP allowance ABI was missing
Liquidity removal called `pair.allowance(...)`, but `PAIR_ABI` did not contain the `allowance` function. The old `.catch(() => 0n)` masked this and forced an unnecessary approval flow every time.

**Fix:** Added `allowance(address,address)` to the LP pair ABI.

### 4. Pools required wallet connection for read-only data
The original app only created an EVM provider after wallet connection.

**Fix:** Added a read-only Numen JSON-RPC provider during initialization. Pool count and pool data can now be read without connecting a wallet; signing is still required for writes.

### 5. Pool discovery was token-address-only
The original Pools page did not show existing pairs unless a token address was entered.

**Fix:** Added live enumeration through `allPairsLength()` + `allPairs(index)` and a clickable pool list (capped at 50 rows per refresh for browser performance).

### 6. Pool refresh behavior
**Fix:** Added live input refresh, explicit refresh button behavior, pool-count refresh, and automatic refresh after pair creation.

### 7. Liquidity position refresh
**Fix:** Liquidity position data now refreshes when entering the token, when opening the Liquidity tab, after adding/removing liquidity, and through the refresh button.

## Static QA performed

- JavaScript syntax check: PASS (`node --check frontend/app.js`)
- DOM ID cross-check: PASS (no `$()` references point to missing HTML IDs)
- Duplicate HTML ID check: PASS
- Real router address present in frontend config: PASS
- Real factory address present in frontend config: PASS
- Numen chain ID: 32026
- No mock balances or simulated transaction hashes added

## Important

The deployed Native NUMN router is already on Mainnet. This ZIP does **not** redeploy or replace that contract. It fixes the frontend integration around the existing deployed router.

The custom AMM/router contracts are not independently audited. Use controlled amounts until independent contract review and end-to-end wallet testing are completed.
