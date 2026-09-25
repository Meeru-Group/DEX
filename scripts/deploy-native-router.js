const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

const FACTORY = process.env.EXISTING_FACTORY || "0x1125b46b31122cF5b99DFeb4575022df5b0f89b8";
const NATIVE_NUMN = "0x0000000000000000000000000000000000000802";
const WNUMN = process.env.WNUMN || "0x2c1BE029955c71E07064Fdba793609D719B218CE";
const FEE_RECIPIENT = process.env.FEE_RECIPIENT || "0x0db8300836bd652c361c4158a8e69167cf33571f";

async function main() {
  const network = await hre.ethers.provider.getNetwork();
  if (network.chainId !== 32026n) {
    throw new Error(`Wrong network: expected 32026, got ${network.chainId}`);
  }

  if (!hre.ethers.isAddress(WNUMN)) {
    throw new Error(`Invalid WNUMN address: ${WNUMN}`);
  }

  const [deployer] = await hre.ethers.getSigners();
  const deployerAddress = await deployer.getAddress();

  console.log("Deployer:", deployerAddress);
  console.log(
    "NUMN balance:",
    hre.ethers.formatEther(await hre.ethers.provider.getBalance(deployer))
  );
  console.log("Factory:", FACTORY);
  console.log("Native NUMN:", NATIVE_NUMN);
  console.log("WNUMN:", WNUMN);
  console.log("Fee recipient:", FEE_RECIPIENT);

  const Router = await hre.ethers.getContractFactory("NumenNativeRouter");

  // This deploys a NEW router. It does not replace the already deployed
  // router configured in the frontend. Update frontend/config.js only after
  // a successful deployment and independent on-chain verification.
  const router = await Router.deploy(
    FACTORY,
    NATIVE_NUMN,
    WNUMN,
    FEE_RECIPIENT
  );

  await router.waitForDeployment();

  const address = await router.getAddress();
  const tx = router.deploymentTransaction();

  console.log("NumenNativeRouter (dual):", address);
  console.log("Deployment tx:", tx ? tx.hash : "unknown");

  const manifest = {
    network: {
      name: "Numen Mainnet",
      chainId: 32026,
      rpc: "https://rpc.numen-network.org"
    },
    contracts: {
      factory: FACTORY,
      nativeNUMN: NATIVE_NUMN,
      wnumN: WNUMN,
      feeRecipient: FEE_RECIPIENT,
      nativeWnumNRouter: address
    },
    deploymentTx: tx ? tx.hash : null,
    note: "Dual Native NUMN + WNUMN router. Existing router addresses are not changed by this script."
  };

  fs.writeFileSync(
    path.join(__dirname, "..", "DEPLOYMENT-NATIVE-WNUMN-ROUTER.json"),
    JSON.stringify(manifest, null, 2)
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
