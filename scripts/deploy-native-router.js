const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

const FACTORY = process.env.EXISTING_FACTORY || "0x1125b46b31122cF5b99DFeb4575022df5b0f89b8";
const NATIVE_NUMN = "0x0000000000000000000000000000000000000802";
const WNUMN = process.env.WNUMN_ADDRESS || "0x2c1BE029955c71E07064Fdba793609D719B218CE";
const FEE_RECIPIENT = process.env.FEE_RECIPIENT || "0x0db8300836bd652c361c4158a8e69167cf33571f";

async function main() {
  const network = await hre.ethers.provider.getNetwork();
  if (network.chainId !== 32026n) throw new Error(`Wrong network: expected 32026, got ${network.chainId}`);

  if (!process.env.DEPLOYER_PRIVATE_KEY) {
    throw new Error("DEPLOYER_PRIVATE_KEY is not available to this GitHub Actions job. Add it under GitHub Settings > Secrets and variables > Actions. A Cloudflare secret is not visible to GitHub Actions.");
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
  const router = await Router.deploy(FACTORY, NATIVE_NUMN, WNUMN, FEE_RECIPIENT);
  await router.waitForDeployment();

  const address = await router.getAddress();
  const tx = router.deploymentTransaction();
  const deploymentReceipt = tx ? await tx.wait() : null;

  console.log("NumenNativeRouter:", address);
  console.log("Deployment tx:", tx ? tx.hash : "unknown");

  const checks = {
    factory: await router.factory(),
    nativeNUMN: await router.nativeNUMN(),
    wnumN: await router.wnumN(),
    feeRecipient: await router.feeRecipient(),
  };

  if (checks.factory.toLowerCase() !== FACTORY.toLowerCase()) throw new Error("Factory constructor check failed");
  if (checks.nativeNUMN.toLowerCase() !== NATIVE_NUMN.toLowerCase()) throw new Error("Native NUMN constructor check failed");
  if (checks.wnumN.toLowerCase() !== WNUMN.toLowerCase()) throw new Error("WNUMN constructor check failed");
  if (checks.feeRecipient.toLowerCase() !== FEE_RECIPIENT.toLowerCase()) throw new Error("Fee recipient constructor check failed");

  const manifest = {
    network: { name: "Numen Mainnet", chainId: 32026, rpc: "https://rpc.numen-network.org" },
    contracts: {
      factory: FACTORY,
      nativeNUMN: NATIVE_NUMN,
      wnumN: WNUMN,
      feeRecipient: FEE_RECIPIENT,
      nativeWnumNRouter: address,
    },
    deploymentTx: tx ? tx.hash : null,
    deploymentBlock: deploymentReceipt ? deploymentReceipt.blockNumber : null,
    routerCodeBytes: (await hre.ethers.provider.getCode(address)).slice(2).length / 2,
    constructorVerification: checks,
    status: "deployed-and-verified-by-deployment-script",
    note: "Dual Native NUMN + WNUMN router. No private key is stored in this manifest."
  };

  fs.writeFileSync(path.join(__dirname, "..", "DEPLOYMENT-NATIVE-WNUMN-ROUTER.json"), JSON.stringify(manifest, null, 2));

  // Only write the router address into the frontend after the real deployment
  // receipt has confirmed the address and constructor state.
  const configPath = path.join(__dirname, "..", "frontend", "config.js");
  if (fs.existsSync(configPath)) {
    let configText = fs.readFileSync(configPath, "utf8");
    configText = configText.replace(
      /nativeRouter:\s*[^,]+,/,
      `nativeRouter: "${address}",`
    );
    fs.writeFileSync(configPath, configText);
    console.log("Frontend config updated with the real deployed router:", address);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
