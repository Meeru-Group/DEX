const ERC20=[
"function balanceOf(address) view returns(uint256)",
"function decimals() view returns(uint8)",
"function symbol() view returns(string)",
"function approve(address,uint256) returns(bool)"
];
const FACTORY=["function allPairsLength() view returns(uint256)","function allPairs(uint256) view returns(address)","function getPair(address,address) view returns(address)"];
const PAIR=["function token0() view returns(address)","function token1() view returns(address)","function reserve0() view returns(uint256)","function reserve1() view returns(uint256)","function totalSupply() view returns(uint256)","function balanceOf(address) view returns(uint256)"];
const ROUTER=[
"function addLiquidityNative(address token,uint256 tokenAmount) payable returns(uint256)",
"function removeLiquidityNative(address token,uint256 liquidity) returns(uint256,uint256)",
"function swapExactNativeForTokens(uint256,address,address) payable returns(uint256)",
"function swapExactTokensForNative(uint256,uint256,address,address) returns(uint256)",
"function getAmountOut(uint256,uint256,uint256) view returns(uint256)"
];
let provider,signer,user,modeIn="native",modeOut="token",selectedToken="";
const $=id=>document.getElementById(id);
document.querySelectorAll(".tab").forEach(b=>b.onclick=()=>{document.querySelectorAll(".tab").forEach(x=>x.classList.remove("active"));document.querySelectorAll(".section").forEach(x=>x.classList.remove("active"));b.classList.add("active");$(b.dataset.tab).classList.add("active");});
async function connect(){
 if(!window.ethereum) throw Error("Install an EVM wallet");
 provider=new ethers.BrowserProvider(window.ethereum); signer=await provider.getSigner(); user=await signer.getAddress();
 const net=await provider.getNetwork(); if(Number(net.chainId)!==DEX_CONFIG.chainId) throw Error("Switch wallet to Numen Mainnet (32026)");
 $("connect").textContent=user.slice(0,6)+"…"+user.slice(-4); $("swapBtn").textContent="Enter amount";
}
$("connect").onclick=async()=>{try{await connect()}catch(e){$("swapStatus").textContent=e.shortMessage||e.message}};
$("swapBtn").onclick=async()=>{
 try{
  if(!signer){await connect();return}
  if(DEX_CONFIG.router.startsWith("REPLACE"))throw Error("Deploy contracts and set addresses in config.js");
  const amount=$("amountIn").value;if(!amount||Number(amount)<=0)throw Error("Enter an amount");
  if(modeIn==="native"){
    if(!selectedToken)throw Error("Select an output token");
    const tx=await new ethers.Contract(DEX_CONFIG.router,ROUTER,signer).swapExactNativeForTokens(0,selectedToken,user,{value:ethers.parseEther(amount)});
    $("swapStatus").textContent="Submitted: "+tx.hash;await tx.wait();$("swapStatus").textContent="Confirmed: "+tx.hash;
  }else{$("swapStatus").textContent="Use the token approval flow after selecting an ERC-20 input token."}
 }catch(e){$("swapStatus").textContent=e.shortMessage||e.message||String(e)}
};
$("tokenOut").onclick=()=>{ $("tokenModal").classList.add("open") };
$("closeModal").onclick=()=>$("tokenModal").classList.remove("open");
$("chooseToken").onclick=()=>{selectedToken=$("tokenAddress").value.trim();if(!ethers.isAddress(selectedToken))return alert("Invalid address");$("tokenOut").textContent=selectedToken.slice(0,6)+"…"+selectedToken.slice(-4);$("tokenModal").classList.remove("open")};
$("flip").onclick=()=>{modeIn=modeIn==="native"?"token":"native";modeOut=modeIn==="native"?"token":"native";$("tokenIn").textContent=modeIn==="native"?"NUMN ▾":"ERC-20 ▾";$("tokenOut").textContent=modeOut==="native"?"NUMN ▾":"Select token ▾";};
async function loadPools(){
 const box=$("poolList");box.innerHTML="<div class='muted'>Reading pools…</div>";
 try{
  if(DEX_CONFIG.factory.startsWith("REPLACE"))throw Error("Factory address not configured");
  const f=new ethers.Contract(DEX_CONFIG.factory,FACTORY,provider);const n=Number(await f.allPairsLength());
  if(!n){box.innerHTML="<div class='muted'>No pools created yet.</div>";return}
  let html="";
  for(let i=0;i<n;i++){
    const p=new ethers.Contract(await f.allPairs(i),PAIR,provider);
    const [t0,t1,r0,r1]=await Promise.all([p.token0(),p.token1(),p.reserve0(),p.reserve1()]);
    html+=`<div class="pool"><div><b>${t0.slice(0,6)}…${t0.slice(-4)} / ${t1.slice(0,6)}…${t1.slice(-4)}</b><div class="muted">Reserves: ${ethers.formatEther(r0)} / ${ethers.formatEther(r1)}</div></div><span class="pill">ON-CHAIN</span></div>`;
  }
  box.innerHTML=html;
 }catch(e){box.innerHTML="<div class='muted'>"+(e.shortMessage||e.message)+"</div>"}
}
$("refreshPools").onclick=loadPools;
$("addLiq").onclick=async()=>{
 try{
  if(!signer)await connect();
  const token=$("liqToken").value.trim();if(!ethers.isAddress(token))throw Error("Invalid token address");
  const ta=$("liqAmount").value,na=$("liqNative").value;if(!ta||!na)throw Error("Enter both amounts");
  const tokenC=new ethers.Contract(token,ERC20,signer);const dec=await tokenC.decimals();const amount=ethers.parseUnits(ta,dec);
  const approve=await tokenC.approve(DEX_CONFIG.router,amount);await approve.wait();
  const tx=await new ethers.Contract(DEX_CONFIG.router,ROUTER,signer).addLiquidityNative(token,amount,{value:ethers.parseEther(na)});
  $("liqStatus").textContent="Liquidity submitted: "+tx.hash;await tx.wait();$("liqStatus").textContent="Liquidity confirmed: "+tx.hash;loadPools();
 }catch(e){$("liqStatus").textContent=e.shortMessage||e.message}
};
$("removeBtn").onclick=()=>{$("liqStatus").textContent="Remove flow requires the LP token amount for the exact NUMN/token pair; select the pool and LP position in the production position manager."};
loadPools();
