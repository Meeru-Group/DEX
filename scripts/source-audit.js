const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const router = fs.readFileSync(path.join(root, "contacts", "NumenNativeRouter.sol"), "utf8");
const app = fs.readFileSync(path.join(root, "frontend", "app.js"), "utf8");
const config = fs.readFileSync(path.join(root, "frontend", "config.js"), "utf8");
const hardhat = fs.readFileSync(path.join(root, "hardhat.config.js"), "utf8");
const manifestPath = path.join(root, "DEPLOYMENT-NATIVE-WNUMN-ROUTER.json");
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));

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

const configuredRouter = config.match(/nativeRouter:\s*["'](0x[a-fA-F0-9]{40})["']/i)?.[1] || null;
const manifestRouter = manifest?.contracts?.nativeWnumNRouter || null;

if (configuredRouter) {
  if (manifest?.status !== "deployed-and-verified-by-deployment-script") {
    throw new Error("frontend/config.js contains a router address but deployment manifest is not verified.");
  }
  if (!manifestRouter || configuredRouter.toLowerCase() !== manifestRouter.toLowerCase()) {
    throw new Error("frontend/config.js router does not match the verified deployment manifest.");
  }
} else if (manifestRouter && manifest?.status === "deployed-and-verified-by-deployment-script") {
  throw new Error("Verified deployment exists but frontend/config.js does not reference the same router.");
}

console.log("Source audit checks passed.");
