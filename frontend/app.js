const $=id=>document.getElementById(id);
let provider,signer;
$("connect").onclick=async()=>{
 if(!window.ethereum){$("status").textContent="Install an EVM wallet.";return;}
 provider=new ethers.BrowserProvider(window.ethereum);
 signer=await provider.getSigner();
 const net=await provider.getNetwork();
 if(Number(net.chainId)!==DEX_CONFIG.chainId){$("status").textContent="Wrong network. Switch wallet to Numen Mainnet (32026).";return;}
 $("status").textContent="Connected: "+await signer.getAddress();
};
$("swap").onclick=async()=>{
 try{
  if(!signer) throw Error("Connect wallet first");
  if(DEX_CONFIG.router==="REPLACE_AFTER_DEPLOY") throw Error("Deploy contracts and set router address in frontend/config.js");
  const tokenIn=$("tokenIn").value.trim(), tokenOut=$("tokenOut").value.trim();
  const amount=ethers.parseUnits($("amount").value,18);
  const minOut=ethers.parseUnits($("minOut").value,18);
  const erc20=new ethers.Contract(tokenIn,["function approve(address,uint256) returns(bool)"],signer);
  const tx1=await erc20.approve(DEX_CONFIG.router,amount); await tx1.wait();
  const router=new ethers.Contract(DEX_CONFIG.router,["function swapExactTokensForTokens(uint256,uint256,address[],address) returns(uint256)"],signer);
  const tx=await router.swapExactTokensForTokens(amount,minOut,[tokenIn,tokenOut],await signer.getAddress());
  $("result").textContent="Submitted: "+tx.hash;
  await tx.wait(); $("result").textContent="Confirmed: "+tx.hash;
 }catch(e){$("result").textContent=e.shortMessage||e.message||String(e);}
};