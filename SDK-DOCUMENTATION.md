# SDK Documentation

## Asset descriptors

`WTMR_NATIVE_ASSET.normalizeAsset(chain, { kind: "native" })` returns a native descriptor with `address: null`. ERC-20 descriptors require a 20-byte address. Numen's configured `0x...0802` precompile is recognized as the native asset interface only when explicitly selected by address; it is not treated as a universal EVM convention.

## Native transaction value

`buildNativeValue(amountWei, asset)` encodes a positive `BigInt` as a JSON-RPC hex value. `requireApproval(asset)` rejects native assets. These helpers do not submit transactions.

## Write gates

Universal writes remain disabled on all chains. Legacy TSC writes remain disabled because the legacy router wraps TC and native-only settlement is not implemented. Numen legacy writes require an explicit verification object; the read-only verifier deliberately does not set the native-settlement proof flag. IBVM remains blocked until chain identity and deployment details are confirmed.
