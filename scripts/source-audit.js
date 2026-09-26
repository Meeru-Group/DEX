const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const router = fs.readFileSync(path.join(root, "contacts", "NumenNativeRouter.sol"), "utf8");
const app = fs.readFileSync(path.join(root, "frontend", "app.js"), "utf8");
const config = fs.readFileSync(path.join(root, "frontend", "config.js"), "utf8");
const hardhat = fs.readFileSync(path.join(root, "hardhat.config.js"), "utf8");

function mustContain(text, needle, label) {
  if (!text.includes(needle)) throw new Error(`Missing ${label}: ${needle}`);
}

mustContain(router, "function addLiquidityWNUMN(", "WNUMN liquidity function");
mustContain(router, "uint256 wnumNAmount", "separate WNUMN amount");
mustContain(router, "uint256 tokenAmount", "separate token amount");
mustContain(router, "using SafeERC20 for IERC20;", "SafeERC20");
mustContain(router, "nonReentrant", "reentrancy guard");
mustContain(router, "_assertPair", "pair asset validation");
mustContain(router, "uint256 received = afterIn - beforeIn;", "actual token input accounting");
mustContain(router, "function swapExactWNUMNForTokensTo(", "explicit WNUMN swap recipient");
mustContain(hardhat, "viaIR: true", "IR compiler stack-depth handling");

mustContain(app, "from: user", "wallet-bound gas simulation");
mustContain(app, "provider.estimateGas(simulationTx)", "real gas estimation");
mustContain(app, "addLiquidityWNUMN(address,uint256,uint256,uint256,address,uint256)", "correct WNUMN ABI");

if (/nativeRouter:\s*["']0x/i.test(config)) {
  throw new Error("frontend/config.js contains a hard-coded router address; deploy script must write the real receipt address.");
}

console.log("Source audit checks passed.");
