const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  const feeRecipient = "0x0db8300836bd652c361c4158a8e69167cf33571f";

  console.log("Network:", hre.network.name);
  console.log("Deployer:", deployer.address);
  console.log("Fee recipient:", feeRecipient);

  const Factory = await hre.ethers.getContractFactory("DEXFactory");
  const factory = await Factory.deploy();
  await factory.waitForDeployment();

  const Router = await hre.ethers.getContractFactory("DEXRouter");
  const router = await Router.deploy(await factory.getAddress(), feeRecipient);
  await router.waitForDeployment();

  console.log("DEXFactory:", await factory.getAddress());
  console.log("DEXRouter:", await router.getAddress());
}

main().catch((e)=>{ console.error(e); process.exit(1); });
