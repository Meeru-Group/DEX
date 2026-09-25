const FACTORY_ABI = [
  "function createPair(address,address) returns(address)",
  "function getPair(address,address) view returns(address)",
  "function allPairsLength() view returns(uint256)"
];
const ROUTER_ABI = [
  "function createPair(address) returns(address)",
  "function getPair(address) view returns(address)",
  "function quote(uint256,address,address) view returns(uint256)",
  "function addLiquidityNUMN(address,uint256,uint256,address,uint256) payable returns(uint256)",
  "function removeLiquidityNUMN(address,uint256,uint256,uint256,address,uint256) returns(uint256,uint256)",
  "function swapExactNUMNForTokens(uint256,address,address,uint256) payable returns(uint256)",
  "function swapExactTokensForNUMN(uint256,uint256,address,address,uint256) returns(uint256)",
  "function swapExactTokensForTokens(uint256,uint256,address,address,address,uint256) returns(uint256)"
];
const ERC20_ABI = [
  "function approve(address,uint256) returns(bool)",
  "function allowance(address,address) view returns(uint256)",
  "function decimals() view returns(uint8)",
  "function balanceOf(address) view returns(uint256)",
  "function symbol() view returns(string)",
  "function name() view returns(string)"
];
const PAIR_ABI = [
  "function token0() view returns(address)",
  "function token1() view returns(address)",
  "function getReserves() view returns(uint112,uint112,uint32)",
  "function totalSupply() view returns(uint256)",
  "function balanceOf(address) view returns(uint256)"
];

let provider, signer, user;
const $ = id => document.getElementById(id);
function setStatus(msg, kind="") {
  if (!$("status")) return;
  $("status").textContent = msg;
  $("status").className = `status ${kind}`;
}
function setPoolStatus(msg, kind="") {
  if (!$("poolStatus")) return;
  $("poolStatus").textContent = msg;
  $("poolStatus").className = `status ${kind}`;
}
function routerReady() {
  return Boolean(DEX_CONFIG.nativeRouter && ethers.isAddress(DEX_CONFIG.nativeRouter));
}
function requireRouter() {
  if (!routerReady()) throw new Error("Native NUMN router is not deployed/configured yet. Deploy NumenNativeRouter on Numen Mainnet, then set its real address in frontend/config.js.");
}
async function connect() {
  if (!window.ethereum) throw new Error("Install an EVM-compatible wallet.");
  provider = new ethers.BrowserProvider(window.ethereum);
  const network = await provider.getNetwork();
  if (Number(network.chainId) !== DEX_CONFIG.chainId) {
    try {
      await window.ethereum.request({method:"wallet_switchEthereumChain",params:[{chainId:"0x"+DEX_CONFIG.chainId.toString(16)}]});
      provider = new ethers.BrowserProvider(window.ethereum);
    } catch (_) {
      throw new Error(`Wrong network. Switch wallet to Numen Mainnet (Chain ID ${DEX_CONFIG.chainId}).`);
    }
  }
  signer = await provider.getSigner();
  user = await signer.getAddress();
  if ($("walletAddress")) $("walletAddress").textContent = `${user.slice(0,6)}…${user.slice(-4)}`;
  if ($("connect")) {
    $("connect").textContent = "Connected";
    $("connect").classList.add("connected");
  }
  await refreshBalances();
}
async function tokenMeta(token) {
  const c = new ethers.Contract(token, ERC20_ABI, provider);
  const dec = Number(await c.decimals());
  return {c, dec, symbol: await c.symbol(), name: await c.name()};
}
function deadline() { return Math.floor(Date.now()/1000)+20*60; }
async function refreshBalances() {
  if (!provider || !user) return;
  const bal = await provider.getBalance(user);
  if ($("walletBalance")) $("walletBalance").textContent = `${Number(ethers.formatEther(bal)).toFixed(4)} NUMN`;
  if ($("nativeBalance")) $("nativeBalance").textContent = `${Number(ethers.formatEther(bal)).toFixed(4)} NUMN`;
}
async function readPool(token) {
  if (!ethers.isAddress(token)) throw new Error("Enter a valid ERC-20 token address.");
  const f = new ethers.Contract(DEX_CONFIG.factory, FACTORY_ABI, provider);
  const pair = await f.getPair(DEX_CONFIG.nativeNUMN, token);
  if (pair === ethers.ZeroAddress) return null;
  const p = new ethers.Contract(pair, PAIR_ABI, provider);
  const [t0,t1,res,total] = await Promise.all([p.token0(),p.token1(),p.getReserves(),p.totalSupply()]);
  const m = await tokenMeta(token);
  const nativeFirst = t0.toLowerCase() === DEX_CONFIG.nativeNUMN.toLowerCase();
  const nativeReserve = nativeFirst ? res[0] : res[1];
  const tokenReserve = nativeFirst ? res[1] : res[0];
  return {pair, token0:t0, token1:t1, numN:ethers.formatEther(nativeReserve),
          token:ethers.formatUnits(tokenReserve,m.dec), lpSupply:ethers.formatEther(total), symbol:m.symbol};
}
async function renderPool(token) {
  if (!provider || !ethers.isAddress(token)) return;
  try {
    const p = await readPool(token);
    if (!p) {
      if ($("poolCard")) $("poolCard").classList.add("hidden");
      setPoolStatus("No NUMN pool exists for this token yet.");
      return;
    }
    if ($("poolCard")) $("poolCard").classList.remove("hidden");
    if ($("pairAddress")) $("pairAddress").textContent = `${p.pair.slice(0,8)}…${p.pair.slice(-6)}`;
    if ($("reserveNumN")) $("reserveNumN").textContent = `${Number(p.numN).toLocaleString(undefined,{maximumFractionDigits:6})} NUMN`;
    if ($("reserveToken")) $("reserveToken").textContent = `${Number(p.token).toLocaleString(undefined,{maximumFractionDigits:6})} ${p.symbol}`;
    if ($("lpSupply")) $("lpSupply").textContent = p.lpSupply;
    if ($("poolSymbol")) $("poolSymbol").textContent = p.symbol;
    setPoolStatus("Live on-chain pool data", "ok");
  } catch(e) { setPoolStatus(e.shortMessage || e.message, "error"); }
}
function showTab(id) {
  document.querySelectorAll(".view").forEach(x=>x.classList.remove("active"));
  document.querySelectorAll(".navtab").forEach(x=>x.classList.remove("active"));
  const v=$(id); if(v) v.classList.add("active");
  const b=document.querySelector(`.navtab[data-view="${id}"]`); if(b)b.classList.add("active");
  window.scrollTo({top:0,behavior:"smooth"});
}
document.querySelectorAll(".navtab").forEach(b=>b.onclick=()=>showTab(b.dataset.view));

$("connect").onclick=async()=>{try{await connect();setStatus("Wallet connected.", "ok")}catch(e){setStatus(e.shortMessage||e.message,"error")}};

async function createPair() {
  try {
    requireRouter(); if(!signer) await connect();
    const token=($("token")?.value.trim() || $("liqToken")?.value.trim() || $("poolToken")?.value.trim());
    if(!ethers.isAddress(token) || token.toLowerCase()===DEX_CONFIG.nativeNUMN.toLowerCase()) throw new Error("Enter a valid ERC-20 token address.");
    setStatus("Confirm pool creation in your wallet…");
    const r=new ethers.Contract(DEX_CONFIG.nativeRouter,ROUTER_ABI,signer);
    const tx=await r.createPair(token);
    setStatus(`Pair submitted: ${tx.hash}`);
    await tx.wait();
    setStatus("NUMN/token pool created on-chain.", "ok");
    await renderPool(token);
  }catch(e){setStatus(e.shortMessage||e.message,"error")}
}
$("create")?.addEventListener("click",createPair);
$("createPool")?.addEventListener("click",createPair);

$("swapBuy").onclick=async()=>{
  try{
    requireRouter(); if(!signer) await connect();
    const token=$("token").value.trim(), amount=$("swapAmount").value.trim();
    if(!ethers.isAddress(token)||!amount)throw new Error("Enter token address and NUMN amount.");
    const m=await tokenMeta(token), min=ethers.parseUnits($("minOut").value.trim()||"0",m.dec);
    setStatus("Confirm NUMN → Token swap in your wallet…");
    const r=new ethers.Contract(DEX_CONFIG.nativeRouter,ROUTER_ABI,signer);
    const tx=await r.swapExactNUMNForTokens(min,token,user,deadline(),{value:ethers.parseEther(amount)});
    setStatus(`Swap submitted: ${tx.hash}`); await tx.wait();
    setStatus("Swap confirmed on Numen Mainnet.","ok"); await refreshBalances(); await renderPool(token);
  }catch(e){setStatus(e.shortMessage||e.message,"error")}
};
$("swapSell").onclick=async()=>{
  try{
    requireRouter(); if(!signer) await connect();
    const token=$("token").value.trim(), amount=$("swapAmount").value.trim();
    if(!ethers.isAddress(token)||!amount)throw new Error("Enter token address and token amount.");
    const m=await tokenMeta(token), raw=ethers.parseUnits(amount,m.dec);
    const min=ethers.parseUnits($("minOut").value.trim()||"0",18);
    const tokenC=new ethers.Contract(token,ERC20_ABI,signer);
    const allowance=await tokenC.allowance(user,DEX_CONFIG.nativeRouter);
    if(allowance<raw){setStatus("Approve token in your wallet…");const a=await tokenC.approve(DEX_CONFIG.nativeRouter,raw);await a.wait();}
    setStatus("Confirm Token → NUMN swap in your wallet…");
    const r=new ethers.Contract(DEX_CONFIG.nativeRouter,ROUTER_ABI,signer);
    const tx=await r.swapExactTokensForNUMN(raw,min,token,user,deadline());
    setStatus(`Swap submitted: ${tx.hash}`);await tx.wait();
    setStatus("Swap confirmed on Numen Mainnet.","ok");await refreshBalances();await renderPool(token);
  }catch(e){setStatus(e.shortMessage||e.message,"error")}
};

$("add").onclick=async()=>{
  try{
    requireRouter();if(!signer)await connect();
    const token=$("liqToken").value.trim(),numN=$("liqNumN").value.trim(),tok=$("liqTokenAmount").value.trim();
    if(!ethers.isAddress(token)||!numN||!tok)throw new Error("Enter token address, NUMN amount and token amount.");
    const m=await tokenMeta(token),raw=ethers.parseUnits(tok,m.dec),native=ethers.parseEther(numN);
    const tokenC=new ethers.Contract(token,ERC20_ABI,signer),allowance=await tokenC.allowance(user,DEX_CONFIG.nativeRouter);
    if(allowance<raw){setStatus("Approve token for liquidity…");const a=await tokenC.approve(DEX_CONFIG.nativeRouter,raw);await a.wait();}
    setStatus("Confirm liquidity transaction in your wallet…");
    const r=new ethers.Contract(DEX_CONFIG.nativeRouter,ROUTER_ABI,signer);
    const tx=await r.addLiquidityNUMN(token,raw,0,user,deadline(),{value:native});
    setStatus(`Liquidity submitted: ${tx.hash}`);await tx.wait();
    setStatus("Liquidity added on-chain.","ok");await refreshBalances();await renderPool(token);
  }catch(e){setStatus(e.shortMessage||e.message,"error")}
};

async function loadPoolFrom(id){
  try{if(!provider)await connect();const token=$(id).value.trim();await renderPool(token)}
  catch(e){setPoolStatus(e.shortMessage||e.message,"error")}
}
$("loadPool")?.addEventListener("click",()=>loadPoolFrom("liqToken"));
$("refreshPool")?.addEventListener("click",()=>loadPoolFrom("poolToken"));
$("token")?.addEventListener("input",()=>renderPool($("token").value.trim()));
$("poolToken")?.addEventListener("change",()=>loadPoolFrom("poolToken"));

if(!routerReady()){
  setStatus("Native NUMN router is not configured. Swap/create/add-liquidity transactions are disabled until the real Mainnet router address is deployed and configured.","error");
}
