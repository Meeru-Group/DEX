# WTMR Universal DEX frontend modules

These modules are a safe integration foundation, not a claim that the Universal AMM has been deployed.

## Load order

1. `chain-registry.js`
2. `native-asset.js`
3. `sdk.js`

## Safety behavior

- Universal Router writes are disabled on all three networks.
- Numen legacy writes require an explicit verification object. The bundled read-only verifier deliberately does not certify native settlement and therefore cannot unlock writes.
- TSC legacy compatibility is disabled: the legacy router wraps TC, contrary to the requested native-only model.
- IBVM is disabled because the requested chain ID 2107 is not confirmed as mainnet; this project does not silently adopt candidate ID 2105.
- Native assets are represented as `kind: "native"` with no ERC-20 contract address.
- Native assets never enter the ERC-20 approval path.
- Existing WNUMN/WrappedTC contracts remain legacy metadata only.

## SDK scope

`WTMR_UNIVERSAL_SDK.createReadClient(chainKey, provider)` supports network identity checks, router/factory code-presence checks, router `factory()` linkage checks, ERC-20 balance/code reads and native balance reads. It does not expose swap, approval, liquidity, signing or transaction submission methods.

## Native AMM constraint

A conventional ERC-20/ERC-20 pair cannot hold an EVM native coin as a token. Native liquidity requires a chain adapter/pair design that accounts for `msg.value` or the chain's documented native precompile, performs native settlement and protects reserve accounting. Do not connect the current generic `DEXPair` to TC or IBVM native assets by pretending they are ERC-20 tokens.

## Integration rules

1. Resolve the selected chain from `WTMR_CHAIN_REGISTRY`.
2. Validate wallet chain ID using `assertChainId`.
3. Use `normalizeAsset` to distinguish native from ERC-20 assets.
4. Skip `approve` for `kind: "native"` and attach transaction value only in a future reviewed adapter.
5. Call `assertUniversalWritesEnabled` before any future universal contract write.
6. Call `assertLegacyWritesAllowed` before any legacy write. Do not pass a verification object based only on bytecode presence; native settlement proof is mandatory.
