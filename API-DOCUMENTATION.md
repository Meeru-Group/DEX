# API Documentation

The current SDK is browser-global and read-only. Load scripts in this order:

```html
<script src="universal/chain-registry.js"></script>
<script src="universal/native-asset.js"></script>
<script src="universal/sdk.js"></script>
```

## `WTMR_UNIVERSAL_SDK.createReadClient(chainKey, provider)`

Creates a read-only client for `numen`, `tsc` or `ibvm`. The provider must implement `getNetwork()`, `getCode(address)` and `call(transaction)`; `getBalance(address)` is required only for native balance queries.

Methods:

- `verifyNetwork()` — checks connected provider chain ID against a configured, non-null chain ID.
- `verifyLegacyDeployment()` — checks router/factory runtime bytecode and the router `factory()` getter. It explicitly does not certify native settlement or enable writes.
- `getTokenBalance(token, owner)` — returns raw ERC-20 balance as `BigInt`.
- `getTokenCode(token)` — returns deployed token runtime bytecode after network validation.
- `getNativeBalance(owner)` — returns raw native balance as `BigInt`.

The SDK intentionally has no transaction submission, approval, swap or liquidity methods. Such methods must not be added until chain-specific settlement is independently verified.
