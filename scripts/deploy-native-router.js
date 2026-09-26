const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

const FACTORY = process.env.EXISTING_FACTORY || "0x1125b46b31122cf5b99dfeb4575022df5b0f89b8";
const NATIVE_NUMN = "0x0000000000000000000000000000000000000802";
const WNUMN = process.env.WNUMN_ADDRESS || "0x2c1BE029955c71E07064Fdba793609D719B218CE";
const FEE_RECIPIENT = process.env.FEE_RECIPIENT || "0x0db8300836bd652c361c4158a8e69167cf33571f";
const MANIFEST_PATH = path.join(__dirname, "..", "DEPLOYMENT-NATIVE-WNUMN-ROUTER.json");
const CONFIG_PATH = path.join(__dirname, "..", "frontend", "config.js");
const RECEIPT_TIMEOUT_MS = Number(process.env.DEPLOYMENT_TIMEOUT_MS || 15 * 60 * 1000);
const POLL_MS = 5000;
const ROUTER_VERSION = "native-router-v2";

function sameAddress(a, b) {
  return typeof a === "string" && typeof b === "string" && a.toLowerCase() === b.toLowerCase();
}

function loadManifest() {
  try {
    if (!fs.existsSync(MANIFEST_PATH)) return null;
    return JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
  } catch (e) {
    console.warn("Could not read deployment manifest; continuing with live deployment:", e.message);
    return null;
  }
}

async function waitForReceipt(provider, txHash, timeoutMs = RECEIPT_TIMEOUT_MS) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const receipt = await provider.getTransactionReceipt(txHash);
    if (receipt) return receipt;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
  throw new Error(`Timed out waiting for deployment transaction ${txHash} after ${Math.round(timeoutMs / 60000)} minutes.`);
}

async function readRouterState(address) {
  if (!hre.ethers.isAddress(address)) return null;
  const code = await hre.ethers.provider.getCode(address);
  if (!code || code === "0x") return null;

  const router = new hre.ethers.Contract(
    address,
    [
      "function factory() view returns(address)",
      "function nativeNUMN() view returns(address)",
      "function wnumN() view returns(address)",
      "function feeRecipient() view returns(address)"
    ],
    hre.ethers.provider
  );

  const [factory, nativeNUMN, wnumN, feeRecipient] = await Promise.all([
    router.factory(),
    router.nativeNUMN(),
    router.wnumN(),
    router.feeRecipient()
  ]);

  return {
    codeBytes: (code.length - 2) / 2,
    codeHash: hre.ethers.keccak256(code),
    factory,
    nativeNUMN,
    wnumN,
    feeRecipient
  };
}

function assertRouterState(state, address, expectedRuntimeHash = null) {
  if (!state) throw new Error(`Router ${address} has no contract code.`);
  if (expectedRuntimeHash && state.codeHash.toLowerCase() !== expectedRuntimeHash.toLowerCase()) {
    throw new Error(`Router bytecode mismatch at ${address}: expected ${expectedRuntimeHash}, got ${state.codeHash}.`);
  }
  if (!sameAddress(state.factory, FACTORY)) throw new Error(`Router factory mismatch at ${address}.`);
  if (!sameAddress(state.nativeNUMN, NATIVE_NUMN)) throw new Error(`Router native NUMN mismatch at ${address}.`);
  if (!sameAddress(state.wnumN, WNUMN)) throw new Error(`Router WNUMN mismatch at ${address}.`);
  if (!sameAddress(state.feeRecipient, FEE_RECIPIENT)) throw new Error(`Router fee recipient mismatch at ${address}.`);
}

function writeFrontendConfig(address, runtimeHash) {
  if (!fs.existsSync(CONFIG_PATH)) return;
  let text = fs.readFileSync(CONFIG_PATH, "utf8");
  const routerLine = `  nativeRouter: "${address}",`;
  const hashLine = `  nativeRouterRuntimeHash: "${runtimeHash}",`;
  if (/nativeRouter:\s*[^,]+,/.test(text)) text = text.replace(/nativeRouter:\s*[^,]+,/, routerLine);
  else text = text.replace(/(feeRecipient:\s*[^,]+,)/, `${routerLine}\n$1`);
  if (/nativeRouterRuntimeHash:\s*[^,]+,/.test(text)) text = text.replace(/nativeRouterRuntimeHash:\s*[^,]+,/, hashLine);
  else text = text.replace(/(nativeRouter:\s*[^,]+,)/, `$1\n${hashLine}`);
  fs.writeFileSync(CONFIG_PATH, text);
}
function writeManifest({ address, txHash, receipt, state, reused }) {
  const manifest = {
    network: { name: "Numen Mainnet", chainId: 32026, rpc: "https://rpc.numen-network.org" },
    contracts: {
      factory: FACTORY,
      nativeNUMN: NATIVE_NUMN,
      wnumN: WNUMN,
      feeRecipient: FEE_RECIPIENT,
      nativeWnumNRouter: address
    },
    deploymentTx: txHash || null,
    deploymentBlock: receipt?.blockNumber ?? null,
    routerCodeBytes: state.codeBytes,
    routerRuntimeHash: state.codeHash,
    routerVersion: ROUTER_VERSION,
    constructorVerification: {
      factory: state.factory,
      nativeNUMN: state.nativeNUMN,
      wnumN: state.wnumN,
      feeRecipient: state.feeRecipient
    },
    status: "deployed-and-verified-by-deployment-script",
    reusedExistingDeployment: Boolean(reused),
    note: "Dual Native NUMN + WNUMN router. Existing verified deployment is reused to prevent duplicate deployments. No private key is stored in this manifest."
  };
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + "\n");
}

async function main() {
  const network = await hre.ethers.provider.getNetwork();
  if (network.chainId !== 32026n) {
    throw new Error(`Wrong network: expected 32026, got ${network.chainId}`);
  }

  if (!process.env.DEPLOYER_PRIVATE_KEY) {
    throw new Error("DEPLOYER_PRIVATE_KEY is not available to this GitHub Actions job. Add it under GitHub Settings > Secrets and variables > Actions.");
  }

  const manifest = loadManifest();
  const existing = manifest?.contracts?.nativeWnumNRouter;
  const artifact = await hre.artifacts.readArtifact("NumenNativeRouter");
  const expectedRuntimeHash = hre.ethers.keccak256(artifact.deployedBytecode);
  console.log("Router version:", ROUTER_VERSION);
  console.log("Expected runtime bytecode hash:", expectedRuntimeHash);

  // Critical safety check: reuse the recorded router only when its live runtime
  // bytecode matches the currently compiled router version and constructor state.
  if (existing && hre.ethers.isAddress(existing)) {
    try {
      const state = await readRouterState(existing);
      assertRouterState(state, existing, expectedRuntimeHash);
      console.log("Existing verified NumenNativeRouter found:", existing);
      console.log("Reusing existing deployment; no new deployment transaction will be sent.");
      writeManifest({
        address: existing,
        txHash: manifest.deploymentTx || null,
        receipt: { blockNumber: manifest.deploymentBlock ?? null },
        state,
        reused: true
      });
      writeFrontendConfig(existing, state.codeHash);
      return;
    } catch (e) {
      console.warn("Recorded router is not a valid live deployment; a new deployment will be attempted:", e.message);
    }
  }

  const signers = await hre.ethers.getSigners();
  if (!signers.length || !signers[0]) {
    throw new Error("No deployer signer is configured. Check GitHub Actions secret DEPLOYER_PRIVATE_KEY.");
  }
  const deployer = signers[0];
  const deployerAddress = await deployer.getAddress();
  console.log("Deployer:", deployerAddress);
  console.log("NUMN balance:", hre.ethers.formatEther(await hre.ethers.provider.getBalance(deployer)));

  const Router = await hre.ethers.getContractFactory("NumenNativeRouter");
  console.log("Sending NumenNativeRouter deployment transaction...");
  const router = await Router.deploy(FACTORY, NATIVE_NUMN, WNUMN, FEE_RECIPIENT);
  const tx = router.deploymentTransaction();
  if (!tx?.hash) throw new Error("Deployment transaction hash was not returned by the provider.");
  console.log("Deployment tx:", tx.hash);

  // Do not use waitForDeployment(), which can wait indefinitely with an RPC
  // that does not return a receipt promptly. Poll the receipt with a hard timeout.
  const deploymentReceipt = await waitForReceipt(hre.ethers.provider, tx.hash);
  if (!deploymentReceipt || deploymentReceipt.status !== 1) {
    throw new Error(`Router deployment transaction failed: ${tx.hash}`);
  }

  const address = await router.getAddress();
  console.log("NumenNativeRouter:", address);
  console.log("Deployment block:", deploymentReceipt.blockNumber);

  const state = await readRouterState(address);
  assertRouterState(state, address, expectedRuntimeHash);

  console.log("Live constructor state verified successfully.");
  console.log(JSON.stringify(state, null, 2));

  writeManifest({ address, txHash: tx.hash, receipt: deploymentReceipt, state, reused: false });
  writeFrontendConfig(address, state.codeHash);
  console.log("Frontend config updated with verified router:", address);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
