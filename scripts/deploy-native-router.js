const fs = require("fs");
const path = require("path");
const https = require("https");
const { ethers } = require("ethers");
require("dotenv").config();

const RPC_URL = process.env.NUMEN_RPC || "https://rpc.numen-network.org";
const CHAIN_ID = 32026;
const FACTORY = "0x1125b46b31122cf5b99dfeb4575022df5b0f89b8";
const NATIVE_NUMN = "0x0000000000000000000000000000000000000802";
const WNUMN = "0x2c1be029955c71e07064fdba793609d719b218ce";
const FEE_WALLET = "0x0db8300836bd652c361c4158a8e69167cf33571f";

const PRIVATE_KEY = process.env.DEPLOYER_PRIVATE_KEY;
if (!PRIVATE_KEY) throw new Error("DEPLOYER_PRIVATE_KEY is missing in .env");

for (const [name, value] of Object.entries({ FACTORY, NATIVE_NUMN, WNUMN, FEE_WALLET })) {
  if (!ethers.isAddress(value)) throw new Error(`${name} is not a valid address: ${value}`);
}

const wallet = new ethers.Wallet(PRIVATE_KEY);

function rpc(method, params = []) {
  return new Promise((resolve, reject) => {
    const url = new URL(RPC_URL);
    const body = JSON.stringify({ jsonrpc: "2.0", id: Date.now(), method, params });
    const req = https.request({
      hostname: url.hostname,
      port: url.port || 443,
      path: url.pathname + url.search,
      method: "POST",
      timeout: 120000,
      headers: {
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(body),
        "User-Agent": "WTMR-DEX-Router-Deployment/1.0"
      }
    }, res => {
      let data = "";
      res.setEncoding("utf8");
      res.on("data", chunk => { data += chunk; });
      res.on("end", () => {
        try {
          const json = JSON.parse(data);
          if (json.error) return reject(new Error(`${method}: ${json.error.message || JSON.stringify(json.error)}`));
          resolve(json.result);
        } catch (e) {
          reject(new Error(`${method}: invalid JSON-RPC response`));
        }
      });
    });
    req.on("timeout", () => req.destroy(new Error(`${method}: RPC timeout`)));
    req.on("error", reject);
    req.write(body);
    req.end();
  });
}

function findArtifact() {
  const candidates = [
    path.join(process.cwd(), "artifacts", "contacts", "NumenNativeRouter.sol", "NumenNativeRouter.json"),
    path.join(process.cwd(), "artifacts", "contracts", "NumenNativeRouter.sol", "NumenNativeRouter.json")
  ];
  const found = candidates.find(fs.existsSync);
  if (!found) throw new Error("NumenNativeRouter artifact not found. Compile first.");
  return found;
}

async function waitForReceipt(hash) {
  const started = Date.now();
  while (Date.now() - started < 300000) {
    const receipt = await rpc("eth_getTransactionReceipt", [hash]);
    if (receipt) return receipt;
    await new Promise(r => setTimeout(r, 4000));
  }
  throw new Error(`Receipt timeout: ${hash}`);
}

async function main() {
  console.log("NUMEN MAINNET DUAL ROUTER DEPLOYMENT");
  const chainId = Number(BigInt(await rpc("eth_chainId")));
  if (chainId !== CHAIN_ID) throw new Error(`Wrong chain ID: ${chainId}`);

  console.log("Deployer:", wallet.address);
  console.log("Factory:", FACTORY);
  console.log("Native NUMN:", NATIVE_NUMN);
  console.log("WNUMN:", WNUMN);
  console.log("Fee wallet:", FEE_WALLET);

  const factoryCode = await rpc("eth_getCode", [FACTORY, "latest"]);
  const wnumCode = await rpc("eth_getCode", [WNUMN, "latest"]);
  if (factoryCode === "0x") throw new Error("Factory contract code not found");
  if (wnumCode === "0x") throw new Error("WNUMN contract code not found");

  // Native NUMN is a precompile; verify it through decimals(), not eth_getCode().
  const decimals = await rpc("eth_call", [{ to: NATIVE_NUMN, data: "0x313ce567" }, "latest"]);
  if (Number(BigInt(decimals)) !== 18) throw new Error(`Native NUMN decimals mismatch: ${decimals}`);

  const artifactPath = findArtifact();
  const artifact = JSON.parse(fs.readFileSync(artifactPath, "utf8"));
  if (!artifact.bytecode || artifact.bytecode === "0x") throw new Error("Router bytecode is empty");

  const factory = new ethers.ContractFactory(artifact.abi, artifact.bytecode);
  const deployTx = factory.getDeployTransaction(FACTORY, NATIVE_NUMN, WNUMN, FEE_WALLET);
  if (!deployTx.data) throw new Error("Could not build deployment bytecode");

  const nonce = Number(BigInt(await rpc("eth_getTransactionCount", [wallet.address, "pending"])));
  const gasEstimate = BigInt(await rpc("eth_estimateGas", [{ from: wallet.address, data: deployTx.data, value: "0x0" }]));
  const gasLimit = gasEstimate * 120n / 100n;
  const gasPrice = BigInt(await rpc("eth_gasPrice"));
  const balance = BigInt(await rpc("eth_getBalance", [wallet.address, "latest"]));
  const maxCost = gasLimit * gasPrice;
  if (balance < maxCost) throw new Error(`Insufficient NUMN. Need about ${ethers.formatEther(maxCost)} NUMN`);

  const signed = await wallet.signTransaction({
    chainId: CHAIN_ID,
    nonce,
    gasPrice,
    gasLimit,
    value: 0n,
    data: deployTx.data
  });

  const hash = await rpc("eth_sendRawTransaction", [signed]);
  console.log("Deployment TX:", hash);
  const receipt = await waitForReceipt(hash);
  if (receipt.status !== "0x1") throw new Error("Deployment transaction reverted");

  const router = receipt.contractAddress;
  if (!router || !ethers.isAddress(router)) throw new Error("No valid router address in receipt");

  const code = await rpc("eth_getCode", [router, "latest"]);
  if (code === "0x") throw new Error("Router code not found after successful receipt");

  const iface = new ethers.Interface(artifact.abi);
  async function read(name) {
    const data = iface.encodeFunctionData(name, []);
    const result = await rpc("eth_call", [{ to: router, data }, "latest"]);
    return iface.decodeFunctionResult(name, result)[0];
  }

  const values = {
    factory: await read("factory"),
    nativeNUMN: await read("nativeNUMN"),
    wnumN: await read("wnumN"),
    feeRecipient: await read("feeRecipient")
  };

  for (const [name, expected] of Object.entries({ factory: FACTORY, nativeNUMN: NATIVE_NUMN, wnumN: WNUMN, feeRecipient: FEE_WALLET })) {
    if (values[name].toLowerCase() !== expected.toLowerCase()) {
      throw new Error(`${name} verification failed: ${values[name]}`);
    }
  }

  const manifest = {
    network: { name: "Numen Mainnet", chainId: CHAIN_ID, rpc: RPC_URL },
    router,
    deploymentTx: hash,
    deploymentBlock: Number(BigInt(receipt.blockNumber)),
    factory: FACTORY,
    nativeNUMN: NATIVE_NUMN,
    wnumN: WNUMN,
    feeRecipient: FEE_WALLET,
    routerCodeBytes: (code.length - 2) / 2,
    verified: true,
    deployedAt: new Date().toISOString()
  };

  fs.writeFileSync(
    path.join(process.cwd(), "DEPLOYMENT-NATIVE-WNUMN-ROUTER.json"),
    JSON.stringify(manifest, null, 2)
  );

  console.log("DEPLOYMENT SUCCESS");
  console.log("Router:", router);
  console.log("Block:", manifest.deploymentBlock);
  console.log("Router code bytes:", manifest.routerCodeBytes);
  console.log("ON-CHAIN VERIFICATION:", values);
}

main().catch(error => {
  console.error("DEPLOYMENT FAILED");
  console.error(error.stack || error.message || error);
  process.exit(1);
});
