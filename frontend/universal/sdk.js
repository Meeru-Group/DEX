/* Read-only-first chain SDK. It deliberately exposes no transaction sender.
 * A write adapter must be added only after chain-native settlement is verified.
 */
(function (global) {
  "use strict";
  const registry = global.WTMR_CHAIN_REGISTRY;
  const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
  const BALANCE_OF = "0x70a08231";
  const FACTORY = "0xc45a0155";
  const ZERO = "0x" + "0".repeat(64);

  function assertAddress(value, label) {
    if (!ADDRESS.test(value || "")) throw new Error("Invalid " + label + " address.");
    return value;
  }
  function wordAddress(address) { return address.toLowerCase().replace(/^0x/, "").padStart(64, "0"); }
  function decodeAddress(data) {
    if (typeof data !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(data)) return null;
    return "0x" + data.slice(-40);
  }
  function decodeUint(data) {
    if (typeof data !== "string" || !/^0x[0-9a-fA-F]{64,}$/.test(data)) throw new Error("Invalid uint256 RPC response.");
    return BigInt(data);
  }
  function createReadClient(chainKey, provider) {
    const chain = registry.getChain(chainKey);
    if (!provider || typeof provider.getNetwork !== "function" || typeof provider.getCode !== "function" || typeof provider.call !== "function") {
      throw new Error("A compatible read-only JSON-RPC provider is required.");
    }
    async function verifyNetwork() {
      const network = await provider.getNetwork();
      if (chain.chainId === null || Number(network.chainId) !== chain.chainId) {
        throw new Error("Wrong or unverified network for " + chain.name + ".");
      }
      return true;
    }
    async function codeAt(address, label) {
      assertAddress(address, label);
      const code = await provider.getCode(address);
      if (!code || code === "0x" || /^0x0*$/.test(code)) throw new Error(label + " has no deployed runtime bytecode.");
      return code;
    }
    async function verifyLegacyDeployment() {
      await verifyNetwork();
      const legacy = chain.legacy;
      if (!legacy || !legacy.router || !legacy.factory) throw new Error("Legacy deployment addresses are not configured.");
      await Promise.all([
        codeAt(legacy.router, "Router"),
        codeAt(legacy.factory, "Factory")
      ]);
      const returned = decodeAddress(await provider.call({ to: legacy.router, data: FACTORY }));
      if (!returned || returned.toLowerCase() !== legacy.factory.toLowerCase()) {
        throw new Error("Router factory() does not match the configured factory.");
      }
      return Object.freeze({
        chainId: true, routerCode: true, factoryCode: true,
        routerFactoryMatch: true,
        // Native settlement semantics require a chain-specific behavioral test.
        nativeAssetInterface: false,
        readOnlyVerified: true,
        writesAllowed: false,
        note: "Bytecode presence and router/factory linkage are verified only. Native settlement semantics and security remain unverified."
      });
    }
    async function getTokenBalance(tokenAddress, owner) {
      await verifyNetwork();
      assertAddress(tokenAddress, "token");
      assertAddress(owner, "wallet");
      const result = await provider.call({ to: tokenAddress, data: BALANCE_OF + wordAddress(owner) });
      return decodeUint(result);
    }
    async function getTokenCode(tokenAddress) {
      await verifyNetwork();
      return codeAt(tokenAddress, "Token");
    }
    async function getNativeBalance(owner) {
      await verifyNetwork();
      assertAddress(owner, "wallet");
      if (typeof provider.getBalance !== "function") throw new Error("Provider does not support native balance queries.");
      return BigInt(await provider.getBalance(owner));
    }
    return Object.freeze({
      chain,
      verifyNetwork,
      verifyLegacyDeployment,
      getTokenBalance,
      getTokenCode,
      getNativeBalance
    });
  }
  global.WTMR_UNIVERSAL_SDK = Object.freeze({ createReadClient, assertAddress, decodeUint });
})(window);
