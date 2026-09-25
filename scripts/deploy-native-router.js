const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

const FACTORY = process.env.EXISTING_FACTORY || "0x1125b46b31122cF5b99DFeb4575022df5b0f89b8";
const NATIVE_NUMN = "0x0000000000000000000000000000000000000802";
const FEE_RECIPIENT = process.env.FEE_RECIPIENT || "0x0db8300836bd652c361c4158a8e69167cf33571f";

async function main() {
  const network = await hre.ethers.provider.getNetwork();
  if (network.chainId !== 32026n) {
    throw new Error(`Wrong network: expected 32026, got ${network.chainId}`);
  }

  const [deployer] = await hre.ethers.getSigners();
  console.log("Deployer:", await deployer.getAddress());
  console.log("NUMN balance:", hre.ethers.formatEther(await hre.ethers.provider.getBalance(deployer)));

  const Router = await hre.ethers.getContractFactory("NumenNativeRouter");
  const router = await Router.deploy(FACTORY, NATIVE_NUMN, FEE_RECIPIENT);
  await router.waitForDeployment();

  const address = await router.getAddress();
  const tx = router.deploymentTransaction();
  console.log("NumenNativeRouter:", address);
  console.log("Deployment tx:", tx ? tx.hash : "unknown");

  const manifest = {
    network: { name: "Numen Mainnet", chainId: 32026, rpc: "https://rpc.numen-network.org" },
    contracts: {
      factory: FACTORY,
      nativeNUMN: NATIVE_NUMN,
      feeRecipient: FEE_RECIPIENT,
      nativeRouter: address
    },
    deploymentTx: tx ? tx.hash : null,
    note: "Native NUMN router; no WNUMN wrapper."
  };
  fs.writeFileSync(path.join(__dirname, "..", "DEPLOYMENT-NATIVE-NUMN.json"), JSON.stringify(manifest, null, 2));
}

main().catch((e) => { console.error(e); process.exit(1); });
