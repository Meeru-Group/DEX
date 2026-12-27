/* Native asset helpers. This module never wraps or approves native coins. */
(function (global) {
  "use strict";

  function isNativeAsset(asset) {
    return !!asset && asset.kind === "native";
  }

  function buildNativeValue(amountWei, asset) {
    if (!isNativeAsset(asset)) throw new Error("A native asset descriptor is required.");
    if (typeof amountWei !== "bigint" || amountWei <= 0n) {
      throw new Error("Native transaction value must be a positive bigint in base units.");
    }
    return "0x" + amountWei.toString(16);
  }

  function requireApproval(asset) {
    if (isNativeAsset(asset)) {
      throw new Error("Native coins do not use ERC-20 approvals. Send native value with the transaction.");
    }
    if (!asset || !/^0x[0-9a-fA-F]{40}$/.test(asset.address || "")) {
      throw new Error("Invalid ERC-20 token descriptor.");
    }
    return true;
  }

  function normalizeAsset(chain, token) {
    if (!chain || !Number.isSafeInteger(Number(chain.chainId))) {
      throw new Error("A verified chain descriptor is required.");
    }
    if (token && token.kind === "native") {
      return Object.freeze({
        kind: "native",
        chainId: chain.chainId,
        symbol: chain.nativeCurrency.symbol,
        decimals: chain.nativeCurrency.decimals,
        address: null
      });
    }
    if (!token || !/^0x[0-9a-fA-F]{40}$/.test(token.address || "")) {
      throw new Error("Select a valid ERC-20 token address or native asset.");
    }
    if (chain.nativeAsset && chain.nativeAsset.address &&
        token.address.toLowerCase() === chain.nativeAsset.address.toLowerCase()) {
      return Object.freeze({
        kind: "native",
        chainId: chain.chainId,
        symbol: chain.nativeCurrency.symbol,
        decimals: chain.nativeCurrency.decimals,
        address: null
      });
    }
    return Object.freeze({
      kind: "erc20",
      chainId: chain.chainId,
      address: token.address,
      symbol: token.symbol || null,
      decimals: Number.isInteger(token.decimals) ? token.decimals : null
    });
  }

  global.WTMR_NATIVE_ASSET = Object.freeze({
    isNativeAsset,
    buildNativeValue,
    requireApproval,
    normalizeAsset
  });
})(window);
