const hre=require("hardhat");
async function main(){
 const [deployer]=await hre.ethers.getSigners();
 const fee="0x0db8300836bd652c361c4158a8e69167cf33571f";
 const W=await hre.ethers.getContractFactory("WNUMN"); const w=await W.deploy(); await w.waitForDeployment();
 const F=await hre.ethers.getContractFactory("DEXFactory"); const f=await F.deploy(); await f.waitForDeployment();
 const R=await hre.ethers.getContractFactory("DEXRouter"); const r=await R.deploy(await f.getAddress(),await w.getAddress(),fee); await r.waitForDeployment();
 console.log(JSON.stringify({network:"Numen Mainnet",chainId:32026,deployer:deployer.address,WNUMN:await w.getAddress(),factory:await f.getAddress(),router:await r.getAddress(),feeRecipient:fee},null,2));
}
main().catch(e=>{console.error(e);process.exit(1);});
