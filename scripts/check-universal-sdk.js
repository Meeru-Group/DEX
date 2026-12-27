const fs = require("fs");
const path = require("path");
const vm = require("vm");
const root = path.join(__dirname, "..", "frontend", "universal");
const context = { window: {} };
for (const file of ["chain-registry.js", "native-asset.js", "sdk.js"]) {
  vm.runInNewContext(fs.readFileSync(path.join(root, file), "utf8"), context, { filename: file });
}
const registry = context.window.WTMR_CHAIN_REGISTRY;
const native = context.window.WTMR_NATIVE_ASSET;
function assert(condition, message) { if (!condition) throw new Error(message); }
function mustThrow(fn, fragment) {
  let thrown = false;
  try { fn(); } catch (error) {
    thrown = true;
    assert(String(error.message).includes(fragment), `Unexpected error: ${error.message}`);
  }
  assert(thrown, `Expected throw containing: ${fragment}`);
}
assert(registry.getChain("numen").chainId === 32026, "Numen chain ID");
assert(registry.getChain("tsc").chainId === 330844, "TSC chain ID");
assert(registry.getChain("ibvm").chainId === null, "IBVM remains unverified");
mustThrow(() => registry.assertChainId("ibvm", 2107), "unverified network");
mustThrow(() => registry.assertUniversalWritesEnabled("numen"), "not deployed or audited");
mustThrow(() => registry.assertLegacyWritesAllowed("numen"), "runtime verification");
assert(registry.assertLegacyWritesAllowed("numen", {
  chainId: true, routerCode: true, factoryCode: true, routerFactoryMatch: true,
  nativeAssetInterface: true
}) === true, "explicit verified legacy gate");
mustThrow(() => registry.assertLegacyWritesAllowed("tsc"), "Legacy TSC router wraps TC");
assert(native.isNativeAsset({ kind: "native" }), "native asset discriminator");
const sdk = context.window.WTMR_UNIVERSAL_SDK;
assert(typeof sdk.createReadClient === "function", "read-only SDK factory");
assert(sdk.decodeUint("0x" + "0".repeat(63) + "a") === 10n, "uint256 decoding");
const mockProvider = {
  getNetwork: async () => ({ chainId: 32026n }),
  getCode: async () => "0x60016000",
  call: async ({ data }) => data === "0xc45a0155"
    ? "0x" + "0".repeat(24) + "1125b46b31122cf5b99dfeb4575022df5b0f89b8"
    : "0x" + "0".repeat(63) + "7",
  getBalance: async () => 9n
};
(async () => {
  const client = sdk.createReadClient("numen", mockProvider);
  await client.verifyNetwork();
  const report = await client.verifyLegacyDeployment();
  assert(report.readOnlyVerified === true && report.writesAllowed === false, "read-only deployment check cannot enable writes");
  assert(report.nativeAssetInterface === false, "native settlement remains unverified");
  assert(await client.getTokenBalance("0x0000000000000000000000000000000000000001", "0x0000000000000000000000000000000000000002") === 7n, "ERC20 balance query");
  assert(await client.getNativeBalance("0x0000000000000000000000000000000000000002") === 9n, "native balance query");
  console.log("Universal SDK read-only provider tests PASS");
})().catch((error) => { console.error(error); process.exit(1); });
assert(native.buildNativeValue(1000n, { kind: "native" }) === "0x3e8", "native value encoding");
mustThrow(() => native.requireApproval({ kind: "native" }), "do not use ERC-20 approvals");
mustThrow(() => native.normalizeAsset(registry.getChain("numen"), { address: "bad" }), "valid ERC-20");
const normalized = native.normalizeAsset(registry.getChain("tsc"), { kind: "native" });
assert(normalized.kind === "native" && normalized.address === null && normalized.symbol === "TC",
  "TSC native coin remains native with no contract address");
console.log("Universal SDK safety checks PASS");
