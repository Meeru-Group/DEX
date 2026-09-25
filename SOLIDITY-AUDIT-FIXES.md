# Solidity audit / fixes — real-only

## Scope
Reviewed:
- `contacts/DEXFactory.sol`
- `contacts/DEXPair.sol`
- `contacts/NumenNativeRouter.sol`
- `contacts/WNUMN.sol`
- legacy `DEXRouter.sol`

## Critical / high-impact findings fixed

### 1. Router/source architecture mismatch
The repository frontend expected a dual router (`createNativePair`, `createWNUMNPair`, etc.) while `NumenNativeRouter.sol` was a legacy single-native router. The source is now aligned to the dual interface.

**Action:** a new router deployment is required. Do not overwrite or relabel an existing deployed address until its bytecode and constructor state are independently verified.

### 2. Unsafe ERC-20 interaction pattern
Direct `transfer` / `transferFrom` return-value handling was used throughout the AMM contracts.

**Fix:** `SafeERC20` is used for user/ERC-20 transfers. This also handles tokens that return no boolean value.

### 3. Pair input/output validation
The pair now rejects zero recipients and explicitly checks that post-transfer balances are not below stored reserves.

### 4. Native NUMN handling
Native NUMN is handled through Numen's documented ERC-20 precompile at `0x...0802`; no invented wrapper is used for the native pool path.

### 5. Dual Native/WNUMN pool separation
Native NUMN pools and WNUMN pools use separate factory pairs and explicit router entry points.

### 6. Deadline / slippage protections
All active swap and liquidity entry points have deadline checks and output/min-liquidity checks.

### 7. Legacy router removal from active source
The old `DEXRouter.sol` implementation was replaced by a non-deployable marker file so it cannot be accidentally selected by a deployment script.

## Existing design limitations

- This is custom AMM code and is **not independently audited**.
- The factory is permissionless; any caller can create arbitrary token pairs.
- The pair implements a Uniswap-V2-style constant-product invariant with a 0.30% AMM fee.
- The router additionally charges a 0.05% platform fee.
- Fee-on-transfer/rebasing tokens are not guaranteed to behave like normal ERC-20s across every swap path. Liquidity adds use the actual received token balance, but token behavior should still be restricted/tested.
- No flash-swap callback interface is exposed.
- A new router deployment does not modify any already-deployed router.

## Deployment rule
Never replace an address in the frontend with an unverified address. After deployment, record the actual transaction hash, deployed address, bytecode, and constructor-state reads.
