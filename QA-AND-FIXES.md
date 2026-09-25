# QA and Fixes — Current Numen Mainnet Build

## Verified configuration from the current deployment output

- Chain ID: `32026`
- Factory: `0x1125b46b31122cf5b99dfeb4575022df5b0f89b8`
- Native NUMN: `0x0000000000000000000000000000000000000802`
- WNUMN: `0x2c1be029955c71e07064fdba793609d719b218ce`
- Current router: `0x9159bd24e85f9ab149dcebd6008734ee61d40ba5`
- Fee recipient: `0x0db8300836bd652c361c4158a8e69167cf33571f`
- Deployment TX: `0xe149cc22981156bb2df786235b00024e503bf365691eeefb4c177691376d5aaa`
- Deployment block: `101794`

## Frontend fixes

### 1. Current router integration
`frontend/config.js` now points to the four-argument dual Native NUMN/WNUMN router instead of the historical single-native router.

### 2. Runtime router verification
On startup the frontend reads `factory()`, `nativeNUMN()`, `wnumN()` and `feeRecipient()` from the configured router. Any mismatch stops normal live-data initialization rather than silently using the wrong contract.

### 3. Pool creation uses the canonical Factory
The previous UI called a router `createPair()` alias. The current UI calls `Factory.createPair(nativeNUMN, token)` directly and parses the Factory's canonical `PairCreated` event. This removes dependency on a router-specific pair-creation alias.

### 4. No guessed pair address
A pair address is accepted only from a confirmed receipt event or a subsequent Factory `getPair()` read.

### 5. Liquidity fail-closed behavior
Add liquidity first verifies that the real Factory pair exists. It then checks the token allowance and runs the exact router call through `staticCall` before requesting the wallet signature.

### 6. Removal fail-closed behavior
Removal checks the actual LP balance, allowance and exact router call with `staticCall` before sending the transaction.

### 7. Read-only pools
Pool enumeration and reserve reads work without a wallet connection.

### 8. Zero-reserve handling
Pool price rendering no longer attempts a division when either reserve is zero.

### 9. DOM integrity
The frontend has been checked for duplicate HTML IDs and for JavaScript `$()` references to missing IDs.

### 10. Real-data-only rule
No mock balances, fake prices, simulated pools, fake transaction hashes or artificial success states are included.

## Static checks performed on this package

- `node --check frontend/app.js`: PASS
- HTML duplicate-ID check: PASS
- JavaScript DOM-ID cross-check: PASS
- Current router address present in frontend config: PASS
- Current factory address present in frontend config: PASS
- Old router addresses removed from the active frontend configuration: PASS

## Contract limitation

Frontend fixes cannot change already deployed bytecode. The current package therefore verifies the live router configuration before using it. The contracts are custom and not independently audited.
