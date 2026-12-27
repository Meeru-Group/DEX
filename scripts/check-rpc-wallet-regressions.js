const fs = require("fs");
const path = require("path");
const app = fs.readFileSync(path.join(__dirname, "../frontend/app.js"), "utf8");
const config = fs.readFileSync(path.join(__dirname, "../frontend/tsc-chain-config.example.js"), "utf8");
const errors = [];

function requireText(pattern, message) {
  if (!pattern.test(app)) errors.push(message);
}
requireText(/let connectInFlight = null;/, "Wallet connect single-flight guard is missing.");
requireText(/async function connect\(\)\s*\{\s*if \(connectInFlight\) return connectInFlight;/, "Wallet connect is not protected against duplicate requests.");
requireText(/eth\.request\(\{\s*method:\s*"eth_requestAccounts"\s*\}\)/, "Explicit wallet account request is missing.");
if (app.includes('method: "wallet_requestPermissions"')) errors.push("Duplicate wallet permission pre-request must not be used.");
requireText(/function makeRpcProvider\(url, network, expectedChainId\)/, "RPC timeout/provider factory is missing.");
requireText(/request\.timeout = 12000;/, "RPC request timeout is missing.");
requireText(/const actual = Number\(BigInt\(reported\)\);\s*if \(actual !== expected\)/, "RPC endpoint chain-ID validation is missing.");
requireText(/new ethers\.FallbackProvider\(healthy, expected, \{ quorum: 1 \}\)/, "Validated RPC fallback manager is missing.");
requireText(/const tscReader = await getRpcProvider\("tsc"\);/, "TSC liquidity must use the validated TSC read provider.");
requireText(/readLiquidityPlan\(\{ prov: tscReader, pair, pairAbi: TSC_PAIR_ABI/, "TSC liquidity plan is not read from the TSC provider.");
requireText(/async function renderTscPoolList\(\)[\s\S]*?await getRpcProvider\("tsc"\)/, "TSC Pools list bypasses the validated RPC manager.");
requireText(/TSC pool data unavailable[\s\S]*?not proof that no pools exist/, "TSC RPC failures can still be presented as an empty pool list.");
requireText(/async function tscGetPair\(token, readProvider = null\)[\s\S]*?await getRpcProvider\("tsc"\)/, "TSC pair lookup does not default to the validated RPC manager.");
requireText(/async function realSafeGasLimit\([\s\S]*?simulationProvider = simulationProvider \|\| await getRpcProvider\(activeNetworkMode === "tsc" \? "tsc" : "numen"\)/, "Gas estimation does not use the selected network's validated RPC.");
requireText(/simulationProvider\.estimateGas\(simulationTx\)/, "Real eth_estimateGas call is missing.");
requireText(/maxTxGas = \(blockGasLimit \* 90n\) \/ 100n/, "Gas ceiling is not derived from the live chain block gas limit.");
requireText(/async function refreshPoolOverview\(\)[\s\S]*?await getRpcProvider\("numen"\)/, "Numen Pools overview bypasses the validated public RPC.");
requireText(/async function factoryGetNativePair\(token\)[\s\S]*?await getRpcProvider\("numen"\)/, "Numen factory pair lookup bypasses the validated public RPC.");
requireText(/async function preflightNativeLiquidity\([\s\S]*?await getRpcProvider\("numen"\)/, "Numen native liquidity preflight bypasses the validated public RPC.");
requireText(/async function executeSwap\(\)[\s\S]*?const readProvider = await getRpcProvider\("numen"\)/, "Numen swap preflight has no explicit validated read provider.");
requireText(/const tscReader = await getRpcProvider\("tsc"\);[\s\S]*?tokenMetaWithProvider\(token, tscReader\)/, "TSC swap token metadata is not read from TSC.");
requireText(/function tscRouter\(signerOrProvider\)[\s\S]*?requires an explicit validated reader or signer/, "TSC router can still silently use an unvalidated implicit reader.");
if (app.includes("function pickerProvider(network)")) errors.push("Legacy unvalidated pickerProvider bypass remains.");
if (!config.includes("https://mainnet-rpc.tscscan.com")) {
  errors.push("TSC primary RPC configuration is missing.");
}
if (config.includes("fallbackRpc:")) {
  errors.push("Unverified TSC fallback RPC must not be used as an assumed endpoint.");
}
if (errors.length) {
  console.error("RPC/wallet regression checks FAILED");
  errors.forEach(x => console.error(" - " + x));
  process.exit(1);
}
console.log("PASS RPC/wallet regression checks: single-flight wallet connect, no duplicate permission request, 12s timeout, chain-ID validation, validated per-chain RPC reads, dynamic gas ceiling, and TSC-specific liquidity reads.");
