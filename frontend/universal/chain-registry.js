/* WTMR Universal DEX chain registry.
 * Fail-closed configuration: no chain is enabled for Universal Router writes
 * until its native-asset adapter and deployment are independently verified.
 * Legacy Numen and TSC deployments remain separate compatibility targets.
 */
(function (global) {
  "use strict";

  const CHAINS = Object.freeze({
    numen: Object.freeze({
      key: "numen",
      chainId: 32026,
      name: "Numen Mainnet",
      rpcUrls: ["https://rpc.numen-network.org"],
      explorerUrl: "https://explorer.numen-network.org",
      nativeCurrency: { name: "Numen", symbol: "NUMN", decimals: 18 },
      nativeAsset: Object.freeze({
        kind: "native-precompile",
        address: "0x0000000000000000000000000000000000000802",
        requiresErc20CompatiblePrecompile: true
      }),
      legacy: Object.freeze({
        factory: "0x1125b46b31122cf5b99DFEb4575022df5b0f89b8",
        router: "0x9159bd24e85f9ab149dcebd6008734ee61d40ba5",
        wrappedNativeLegacyOnly: "0x2c1BE029955c71E07064Fdba793609D719B218CE"
      }),
      universal: Object.freeze({ enabled: false, reason: "Universal contracts are not deployed or audited." }),
      legacyCompatibility: Object.freeze({ enabled: true, writesRequireRuntimeVerification: true, requiredChecks: ["chainId", "routerCode", "factoryCode", "routerFactoryMatch", "nativeAssetInterface"] })
    }),
    tsc: Object.freeze({
      key: "tsc",
      chainId: 330844,
      name: "TSC Mainnet",
      rpcUrls: ["https://mainnet-rpc.tscscan.com"],
      explorerUrl: "https://tscscan.com",
      nativeCurrency: { name: "TTcoin", symbol: "TC", decimals: 18 },
      nativeAsset: Object.freeze({
        kind: "native-value",
        address: null,
        wrappedNativeForbidden: true
      }),
      legacy: Object.freeze({
        factory: "0x20bb7aD9637e31f19aBbb28E3D5a214B9B164Db1",
        router: "0xCbD247Aa8F060ed8c612159B6f1713Eae59ad1F4",
        wrappedNativeLegacyOnly: "0x3d072d68bAeC66f4C99646e5C14E9abcBDE2c097"
      }),
      universal: Object.freeze({ enabled: false, reason: "Native-TC settlement and deployed universal contracts are not verified." }),
      legacyCompatibility: Object.freeze({ enabled: false, reason: "Legacy TSC router wraps TC; native-only settlement is not implemented. Bytecode and ABI verification are also outstanding." })
    }),
    ibvm: Object.freeze({
      key: "ibvm",
      requestedChainId: 2107,
      chainId: null,
      name: "IBVM Mainnet (unverified)",
      rpcUrls: [],
      explorerUrl: null,
      nativeCurrency: { name: "IBVM", symbol: "IBVM", decimals: 18 },
      nativeAsset: Object.freeze({ kind: "unverified", address: null }),
      legacy: Object.freeze({ factory: null, router: null, wrappedNativeLegacyOnly: null }),
      universal: Object.freeze({ enabled: false, reason: "Chain identity conflict: requested 2107 is not verified as mainnet." }),
      legacyCompatibility: Object.freeze({ enabled: false, reason: "Confirm the intended mainnet chain ID and verify WTMR contract code." })
    })
  });

  function getChain(key) {
    const chain = CHAINS[String(key || "").toLowerCase()];
    if (!chain) throw new Error("Unsupported chain key: " + key);
    return chain;
  }

  function assertChainId(key, actualChainId) {
    const chain = getChain(key);
    if (chain.chainId === null || Number(actualChainId) !== chain.chainId) {
      throw new Error("Wrong or unverified network. Expected " +
        (chain.chainId === null ? "an owner-confirmed network" : chain.chainId) +
        "; wallet reports " + actualChainId + ".");
    }
    return true;
  }

  function assertUniversalWritesEnabled(key) {
    const chain = getChain(key);
    if (!chain.universal.enabled) throw new Error(chain.universal.reason);
    return true;
  }

  function assertLegacyWritesAllowed(key, verification) {
    const chain = getChain(key);
    if (!chain.legacyCompatibility.enabled) throw new Error(
      chain.legacyCompatibility.reason || "Legacy writes are disabled pending verification."
    );
    if (chain.legacyCompatibility.writesRequireRuntimeVerification) {
      const checks = chain.legacyCompatibility.requiredChecks || [];
      const valid = verification && checks.every((name) => verification[name] === true);
      if (!valid) throw new Error("Legacy contract runtime verification is required before write operations.");
    }
    return true;
  }

  global.WTMR_CHAIN_REGISTRY = Object.freeze({
    chains: CHAINS,
    getChain,
    assertChainId,
    assertUniversalWritesEnabled,
    assertLegacyWritesAllowed
  });
})(window);
