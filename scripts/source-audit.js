const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const router = fs.readFileSync(path.join(root, "contacts", "NumenNativeRouter.sol"), "utf8");
const app = fs.readFileSync(path.join(root, "frontend", "app.js"), "utf8");
const config = fs.readFileSync(path.join(root, "frontend", "config.js"), "utf8");
const tscConfig = fs.readFileSync(path.join(root, "frontend", "tsc-chain-config.example.js"), "utf8");
const sdk = fs.readFileSync(path.join(root, "frontend", "universal", "sdk.js"), "utf8");
const hardhat = fs.readFileSync(path.join(root, "hardhat.config.js"), "utf8");
const manifestPath = path.join(root, "DEPLOYMENT-NATIVE-WNUMN-ROUTER.json");
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));

function mustContain(text, needle, label) {
  if (!text.includes(needle)) throw new Error(`Missing ${label}: ${needle}`);
}

mustContain(router, "function addLiquidityWNUMN(", "WNUMN liquidity function");
if (!tscConfig.includes("tradingEnabled: false") || !tscConfig.includes("enabled: false")) {
  throw new Error("TSC example configuration must remain disabled until direct-native settlement verification.");
}
mustContain(sdk, "writesAllowed: false", "read-only SDK cannot unlock writes");
mustContain(sdk, "nativeAssetInterface: false", "native settlement proof remains blocked");
mustContain(router, "uint256 wnumNAmount", "separate WNUMN amount");
mustContain(router, "uint256 tokenAmount", "separate token amount");
mustContain(router, "using SafeERC20 for IERC20;", "SafeERC20");
mustContain(router, "nonReentrant", "reentrancy guard");
mustContain(router, "_assertPair", "pair asset validation");
mustContain(router, "uint256 received = afterIn - beforeIn;", "actual token input accounting");
mustContain(router, "_nativeTransfer(pair, msg.value);", "precompile liquidity funding");
mustContain(router, "_nativeTransfer(pair, net);", "precompile swap funding");
mustContain(router, "receive() external payable {}", "native pair receiver");
mustContain(app, "preflightNativeLiquidity", "native liquidity preflight");
mustContain(router, "function swapExactWNUMNForTokensTo(", "explicit WNUMN swap recipient");
mustContain(hardhat, "viaIR: true", "IR compiler stack-depth handling");

mustContain(app, "from: user", "wallet-bound gas simulation");
mustContain(app, "simulationProvider.estimateGas(simulationTx)", "real gas estimation on selected validated RPC");
mustContain(app, "simulationProvider = simulationProvider || await getRpcProvider", "chain-validated RPC gas simulation");
mustContain(app, "await getRpcProvider(network)", "chain-validated network read provider");
if (app.includes("function pickerProvider(network)")) throw new Error("Unvalidated pickerProvider bypass remains.");
mustContain(app, "Pass an explicit chain-ID-validated TSC RPC reader", "no implicit unvalidated TSC reader");
mustContain(app, "maxTxGas = (blockGasLimit * 90n) / 100n", "network-derived gas safety ceiling");
mustContain(app, "addLiquidityWNUMN(address,uint256,uint256,uint256,address,uint256)", "correct WNUMN ABI");

const configuredRouter = config.match(/nativeRouter:\s*["'](0x[a-fA-F0-9]{40})["']/i)?.[1] || null;
const configuredHash = config.match(/nativeRouterRuntimeHash:\s*["'](0x[a-fA-F0-9]{64})["']/i)?.[1] || null;
const manifestRouter = manifest?.contracts?.nativeWnumNRouter || null;
const manifestHash = manifest?.routerRuntimeHash || null;

if (configuredRouter && manifestRouter) {
  if (configuredRouter.toLowerCase() !== manifestRouter.toLowerCase()) {
    throw new Error("frontend/config.js router does not match the deployment manifest.");
  }
  // Runtime hashes are written only after a live RPC verification. The package
  // may intentionally ship without one because constructor immutables and
  // compiler metadata make artifact/live hashes unsuitable as a deployment gate.
  if (configuredHash && manifestHash && configuredHash.toLowerCase() !== manifestHash.toLowerCase()) {
    throw new Error("frontend/config.js router runtime hash does not match the deployment manifest.");
  }
} else if (configuredRouter && !manifestRouter) {
  console.warn("Native WNUMN router deployment is pending in the manifest; configured legacy/live router is not certified by this source audit.");
} else if (manifestRouter && manifest?.status === "deployed-and-verified-by-deployment-script" && manifestHash) {
  console.warn("Verified deployment exists in the manifest, but frontend/config.js is intentionally waiting for the current router deployment.");
}


const registry = JSON.parse(fs.readFileSync(path.join(root, "UNIVERSAL-CHAIN-REGISTRY.json"), "utf8"));
const ibvm = registry.chains.find((chain) => chain.key === "ibvm");
if (!ibvm || ibvm.chainId !== null || ibvm.requestedChainId !== 2107 || ibvm.tradingEnabled !== false) {
  throw new Error("IBVM chain-ID conflict must remain fail-closed until owner confirmation.");
}
const numenAuditScript = fs.readFileSync(path.join(root, "scripts", "audit-numen-router-candidates.js"), "utf8");
mustContain(numenAuditScript, "getCode", "read-only Numen router code audit");
mustContain(numenAuditScript, "factoryMatchesExpected", "Numen router factory linkage check");
mustContain(numenAuditScript, "No router is selected automatically", "no automatic router selection");

console.log("Source audit checks passed.");
