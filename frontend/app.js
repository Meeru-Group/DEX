const { chainId, chainName, rpc, explorer, factory, nativeNUMN, wnumN, nativeRouter, feeRecipient, platformFeeBps, ammFeeBps } = DEX_CONFIG;

const FACTORY_ABI = [
  "function createPair(address,address) returns(address)",
  "function getPair(address,address) view returns(address)",
  "function allPairsLength() view returns(uint256)",
  "function allPairs(uint256) view returns(address)",
  "event PairCreated(address indexed token0,address indexed token1,address pair,uint256)"
];

const ROUTER_ABI = [
  // Dual Native NUMN + WNUMN router (deployed router)
  "function createNativePair(address) returns(address)",
  "function getNativePair(address) view returns(address)",
  "function createWNUMNPair(address) returns(address)",
  "function getWNUMNPair(address) view returns(address)",
  "function quote(uint256,address,address) view returns(uint256)",
  "function addLiquidityNUMN(address,uint256,uint256,address,uint256) payable returns(uint256)",
  "function removeLiquidityNUMN(address,uint256,uint256,uint256,address,uint256) returns(uint256,uint256)",
  "function addLiquidityWNUMN(address,uint256,uint256,address,uint256) returns(uint256)",
  "function removeLiquidityWNUMN(address,uint256,uint256,uint256,address,uint256) returns(uint256,uint256)",
  "function swapExactNUMNForTokens(uint256,address,address,uint256) payable returns(uint256)",
  "function swapExactTokensForNUMN(uint256,uint256,address,address,uint256) returns(uint256)",
  "function swapExactWNUMNForTokens(uint256,uint256,address,uint256) returns(uint256)",
  "function swapExactTokensForWNUMN(uint256,uint256,address,address,uint256) returns(uint256)",
  "function swapExactTokensForTokens(uint256,uint256,address,address,address,uint256) returns(uint256)",
  "function factory() view returns(address)",
  "function nativeNUMN() view returns(address)",
  "function wnumN() view returns(address)",
  "function feeRecipient() view returns(address)",
  "event PairCreated(address indexed token,address indexed pair)"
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
  "function balanceOf(address) view returns(uint256)",
  "function allowance(address,address) view returns(uint256)",
  "function approve(address,uint256) returns(bool)"
];

let provider = null;
let signer = null;
let user = null;
let swapMode = "buy";
let lastQuote = null;
const recentPairs = new Map();
let injectedProvider = null;
const discoveredWallets = [];

function announceWalletProvider(event) {
  const detail = event?.detail;
  if (!detail?.provider) return;
  if (!discoveredWallets.some(x => x.provider === detail.provider)) {
    discoveredWallets.push(detail);
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("eip6963:announceProvider", announceWalletProvider);
  // Wallets may announce asynchronously, especially on mobile browsers.
  window.dispatchEvent(new Event("eip6963:requestProvider"));
  setTimeout(() => window.dispatchEvent(new Event("eip6963:requestProvider")), 250);
}

async function getInjectedProviderAsync() {
  const existing = getInjectedProvider();
  if (existing) return existing;

  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    await new Promise(resolve => setTimeout(resolve, 350));
  }

  return getInjectedProvider();
}

function getInjectedProvider() {
  if (injectedProvider) return injectedProvider;

  // Prefer EIP-6963 announced providers. This is the modern wallet discovery path.
  if (discoveredWallets.length) {
    const preferred = discoveredWallets.find(x =>
      /brave|metamask/i.test(`${x.info?.name || ""} ${x.info?.rdns || ""}`)
    );
    injectedProvider = (preferred || discoveredWallets[0]).provider;
    return injectedProvider;
  }

  // Some mobile wallet browsers inject window.ethereum without EIP-6963.
  if (typeof window !== "undefined" && window.ethereum) {
    const providers = Array.isArray(window.ethereum.providers)
      ? window.ethereum.providers
      : [];

    if (providers.length) {
      const preferred = providers.find(p =>
        /brave|metamask/i.test(
          `${p?.providerInfo?.name || p?.name || ""} ${p?.providerInfo?.rdns || ""}`
        )
      );
      injectedProvider = preferred || providers[0];
    } else {
      injectedProvider = window.ethereum;
    }
  }

  return injectedProvider;
}

function walletErrorMessage(error) {
  const code = error?.code;
  if (code === 4001) return "Wallet connection was rejected by the user.";
  if (code === -32002) return "Wallet request is already pending. Open your wallet and approve it.";
  return error?.shortMessage || error?.message || "Wallet connection failed.";
}

const $ = (id) => document.getElementById(id);

function shortAddr(a) {
  return a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "—";
}

function explorerTx(hash) {
  return `${explorer}/tx/${hash}`;
}
function explorerAddress(addr) {
  return `${explorer}/address/${addr}`;
}

function setStatus(msg, kind = "") {
  const el = $("status");
  if (!el) return;
  el.innerHTML = msg;
  el.className = `status ${kind}`;
}
function setPoolStatus(msg, kind = "") {
  const el = $("poolStatus");
  if (!el) return;
  el.innerHTML = msg;
  el.className = `status ${kind}`;
}
function setLiqStatus(msg, kind = "") {
  const el = $("liqStatus");
  if (!el) return;
  el.innerHTML = msg;
  el.className = `status ${kind}`;
}

function routerReady() {
  return Boolean(nativeRouter && ethers.isAddress(nativeRouter));
}

function requireRouter() {
  if (!routerReady()) throw new Error("Native NUMN router is not configured.");
}

const GAS_POLICY = Object.freeze({
  bufferBps: 1200,       // +12% over the node estimate
  extraGas: 12000n,      // small fixed safety margin
  maxGasLimit: 4000000n, // never ask the wallet for an absurd gas limit
  maxEstimatedFee: ethers.parseEther("3") // hard stop before an excessive wallet prompt
});

function formatNumn(value) {
  try { return ethers.formatEther(value); } catch { return "—"; }
}

async function prepareContractTx(method, args = [], overrides = {}, label = "transaction") {
  if (!signer || !provider || !user) throw new Error("Connect your wallet first.");

  const tx = await method.populateTransaction(...args, overrides);
  tx.from = user;

  let estimated;
  try {
    estimated = await provider.estimateGas(tx);
  } catch (e) {
    throw new Error(
      `${label} precheck failed. ${cleanRpcError(e)}`
    );
  }

  if (estimated <= 0n) {
    throw new Error(`${label} returned an invalid gas estimate.`);
  }

  const buffered = estimated + (estimated * BigInt(GAS_POLICY.bufferBps)) / 10000n + GAS_POLICY.extraGas;

  if (buffered > GAS_POLICY.maxGasLimit) {
    throw new Error(
      `${label} requires an unusually high gas limit (${estimated.toString()}). ` +
      `Transaction blocked to prevent an excessive network-fee request.`
    );
  }

  // Numen's Frontier RPC supports the standard Ethereum gas-price field.
  // Pin the current node-reported legacy gas price instead of allowing a
  // mobile wallet to substitute a stale/absurd value.
  let feeData;
  try {
    feeData = await provider.getFeeData();
  } catch {
    throw new Error(
      `${label} was blocked because the Numen RPC did not return fee data.`
    );
  }

  if (feeData.gasPrice == null || feeData.gasPrice <= 0n) {
    throw new Error(
      `${label} was blocked because the Numen RPC returned no usable gas price.`
    );
  }

  tx.gasPrice = feeData.gasPrice;
  delete tx.maxFeePerGas;
  delete tx.maxPriorityFeePerGas;

  tx.gasLimit = buffered;
  delete tx.from;

  const gasPrice = tx.gasPrice ?? null;
  const maxCost = gasPrice != null ? buffered * gasPrice : null;

  if (maxCost != null && maxCost > GAS_POLICY.maxEstimatedFee) {
    throw new Error(
      `${label} estimated network fee is ${formatNumn(maxCost)} NUMN, which exceeds the DEX safety limit of ${formatNumn(GAS_POLICY.maxEstimatedFee)} NUMN. ` +
      `The transaction was blocked before wallet confirmation.`
    );
  }

  return {
    request: tx,
    estimatedGas: estimated,
    gasLimit: buffered,
    gasPrice,
    maxCost
  };
}

async function sendPreparedContractTx(method, args = [], overrides = {}, label = "transaction") {
  const prepared = await prepareContractTx(method, args, overrides, label);

  if (prepared.maxCost != null) {
    setStatus(
      `Estimated network fee: ${fmt(formatNumn(prepared.maxCost), 6)} NUMN · ` +
      `gas ${prepared.gasLimit.toString()}`
    );
  }

  return signer.sendTransaction(prepared.request);
}

function deadline() {
  return Math.floor(Date.now() / 1000) + 20 * 60;
}

function slippageBps() {
  const v = Number($("slippage")?.value || 0.5);
  if (!Number.isFinite(v) || v < 0 || v > 50) throw new Error("Slippage must be between 0% and 50%.");
  return Math.round(v * 100);
}

function minAfterSlippage(amount) {
  const bps = slippageBps();
  return amount * BigInt(10000 - bps) / 10000n;
}

function feeFromAmount(amount) {
  return amount * BigInt(platformFeeBps) / 10000n;
}

function netAfterPlatformFee(amount) {
  const fee = feeFromAmount(amount);
  return amount - fee;
}

function fmt(value, decimals = 4) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  return n.toLocaleString(undefined, { maximumFractionDigits: decimals });
}

async function connect() {
  if (typeof ethers === "undefined") {
    throw new Error("Ethers library failed to load. Refresh the page and try again.");
  }

  const eth = await getInjectedProviderAsync();

  if (!eth || typeof eth.request !== "function") {
    throw new Error(
      "No compatible wallet provider detected. Open this DEX inside Brave Wallet/MetaMask browser, or enable the wallet's dApp provider."
    );
  }

  injectedProvider = eth;

  try {
    // Always request accounts from the actual injected provider.
    await eth.request({ method: "eth_requestAccounts" });
  } catch (e) {
    throw new Error(walletErrorMessage(e));
  }

  // Create a fresh BrowserProvider after account approval.
  provider = new ethers.BrowserProvider(eth, "any");

  let network = await provider.getNetwork();

  if (Number(network.chainId) !== chainId) {
    try {
      await eth.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: "0x" + chainId.toString(16) }]
      });
    } catch (e) {
      const switchCode = e?.code ?? e?.data?.originalError?.code;

      if (switchCode === 4902) {
        try {
          await eth.request({
            method: "wallet_addEthereumChain",
            params: [{
              chainId: "0x" + chainId.toString(16),
              chainName,
              nativeCurrency: {
                name: "NUMN",
                symbol: "NUMN",
                decimals: 18
              },
              rpcUrls: [rpc],
              blockExplorerUrls: [explorer]
            }]
          });

          await eth.request({
            method: "wallet_switchEthereumChain",
            params: [{ chainId: "0x" + chainId.toString(16) }]
          });
        } catch (addError) {
          throw new Error(walletErrorMessage(addError));
        }
      } else {
        throw new Error(
          `Switch wallet to ${chainName} (Chain ID ${chainId}). ${walletErrorMessage(e)}`
        );
      }
    }

    // Recreate provider after wallet network change so ethers reads the new chain.
    provider = new ethers.BrowserProvider(eth, "any");
    network = await provider.getNetwork();
  }

  if (Number(network.chainId) !== chainId) {
    throw new Error(
      `Wrong network. Wallet is on Chain ID ${network.chainId}; Numen Mainnet requires ${chainId}.`
    );
  }

  // Fail early if the configured DEX contracts are not actually deployed.
  await assertContractAddress(factory, "Factory");
  await assertContractAddress(nativeRouter, "Router");

  try {
    signer = await provider.getSigner();
    user = await signer.getAddress();
  } catch (e) {
    throw new Error(walletErrorMessage(e));
  }

  if (!ethers.isAddress(user)) {
    throw new Error("Wallet returned an invalid account address.");
  }

  // Verify that the live router is the router this frontend expects.
  // This catches stale deployments/ABI mismatches before any transaction.
  try {
    const liveRouter = new ethers.Contract(nativeRouter, ROUTER_ABI, provider);
    const [liveFactory, liveNative, liveWnumN, liveFee] = await Promise.all([
      liveRouter.factory(),
      liveRouter.nativeNUMN(),
      liveRouter.wnumN(),
      liveRouter.feeRecipient()
    ]);
    if (liveFactory.toLowerCase() !== factory.toLowerCase()) {
      throw new Error("Router factory mismatch.");
    }
    if (liveNative.toLowerCase() !== nativeNUMN.toLowerCase()) {
      throw new Error("Router native NUMN address mismatch.");
    }
    if (liveWnumN.toLowerCase() !== wnumN.toLowerCase()) {
      throw new Error("Router WNUMN address mismatch.");
    }
    if (liveFee.toLowerCase() !== feeRecipient.toLowerCase()) {
      throw new Error("Router fee recipient mismatch.");
    }
  } catch (e) {
    throw new Error(
      `Live router verification failed. ${e.shortMessage || e.reason || e.message || e}`
    );
  }

  $("connect").textContent = shortAddr(user);
  $("connect").classList.add("connected");
  $("walletAddress").textContent = user;
  $("networkBadge").textContent = `${chainName} • ${chainId}`;

  await refreshBalances();
  await refreshTokenBalance();
  await refreshPoolOverview();
  await loadLiquidityInfo();

  setStatus("Wallet connected to Numen Mainnet.", "ok");
}

async function tokenMeta(token) {
  if (!ethers.isAddress(token)) throw new Error("Invalid ERC-20 address.");
  const c = new ethers.Contract(token, ERC20_ABI, provider);
  const dec = Number(await c.decimals());
  const [symbol, name] = await Promise.all([
    c.symbol().catch(() => "TOKEN"),
    c.name().catch(() => "ERC-20")
  ]);
  return { c, dec, symbol, name };
}

async function refreshBalances() {
  if (!provider || !user) return;
  const bal = await provider.getBalance(user);
  $("walletBalance").textContent = `${fmt(ethers.formatEther(bal), 5)} NUMN`;
  $("nativeBalance").textContent = `${fmt(ethers.formatEther(bal), 5)} NUMN`;
}

async function refreshTokenBalance() {
  if (!provider || !user) return;
  const token = $("token")?.value.trim();
  if (!token || !ethers.isAddress(token)) {
    $("tokenBalance").textContent = "—";
    return;
  }
  try {
    const m = await tokenMeta(token);
    const b = await m.c.balanceOf(user);
    $("tokenBalance").textContent = `${fmt(ethers.formatUnits(b, m.dec), 5)} ${m.symbol}`;
    $("tokenName").textContent = `${m.name} · ${m.dec} decimals`;
    $("receiveSymbol").textContent = m.symbol;
    if (swapMode === "sell") $("paySymbol").textContent = m.symbol;
  } catch {
    $("tokenBalance").textContent = "—";
  }
}

async function readPool(token) {
  if (!ethers.isAddress(token)) {
    throw new Error("Enter a complete valid ERC-20 token contract address.");
  }

  const pair = await getLivePair(token);
  if (pair === ethers.ZeroAddress) return null;

  const code = await provider.getCode(pair);
  if (!code || code === "0x") {
    throw new Error(`Factory returned ${shortAddr(pair)}, but that address has no contract code.`);
  }

  const p = new ethers.Contract(pair, PAIR_ABI, provider);

  let t0, t1, reserves, total;
  try {
    [t0, t1, reserves, total] = await Promise.all([
      p.token0(),
      p.token1(),
      p.getReserves(),
      p.totalSupply()
    ]);
  } catch (e) {
    throw new Error(`Pool contract read failed at ${shortAddr(pair)}: ${cleanRpcError(e)}`);
  }

  const m = await tokenMeta(token);
  const nativeFirst = t0.toLowerCase() === nativeNUMN.toLowerCase();
  const tokenReserve = nativeFirst ? reserves[1] : reserves[0];
  const nativeReserve = nativeFirst ? reserves[0] : reserves[1];

  if (t1.toLowerCase() !== token.toLowerCase() && t0.toLowerCase() !== token.toLowerCase()) {
    throw new Error("Factory pair does not contain the requested token.");
  }

  return {
    pair,
    token0: t0,
    token1: t1,
    numN: nativeReserve,
    tokenReserve,
    lpSupply: total,
    symbol: m.symbol,
    decimals: m.dec
  };
}
async function renderPoolList() {
  const list = $("poolList");
  if (!list || !provider) return;

  list.innerHTML = `<div class="pool-empty">Loading live pools…</div>`;

  try {
    const f = new ethers.Contract(factory, FACTORY_ABI, provider);
    const total = Number(await f.allPairsLength());
    if (!total) {
      list.innerHTML = `<div class="pool-empty"><b>No pools yet</b><span>Create the first Native NUMN / ERC-20 pool above.</span></div>`;
      return;
    }

    const count = Math.min(total, 50);
    const rows = [];
    for (let i = 0; i < count; i++) {
      const pairAddress = await f.allPairs(i);
      const pair = new ethers.Contract(pairAddress, PAIR_ABI, provider);
      const [t0, t1, reserves] = await Promise.all([pair.token0(), pair.token1(), pair.getReserves()]);
      const t0IsNative = t0.toLowerCase() === nativeNUMN.toLowerCase();
      const t1IsNative = t1.toLowerCase() === nativeNUMN.toLowerCase();

      // This DEX UI lists only NUMN/Token pools.
      if (!t0IsNative && !t1IsNative) continue;

      const tokenAddress = t0IsNative ? t1 : t0;
      const tokenIs0 = t0.toLowerCase() === tokenAddress.toLowerCase();
      const tokenReserve = tokenIs0 ? reserves[0] : reserves[1];
      const numNReserve = tokenIs0 ? reserves[1] : reserves[0];
      let symbol = "TOKEN";
      let decimals = 18;
      try {
        const m = await tokenMeta(tokenAddress);
        symbol = m.symbol;
        decimals = m.dec;
      } catch {}
      const price = tokenReserve > 0n
        ? fmt(ethers.formatEther(numNReserve * 10n ** BigInt(decimals) / tokenReserve), 8)
        : "—";
      rows.push(`
        <button class="pool-row" data-token="${tokenAddress}">
          <span><b>NUMN / ${symbol}</b><small>${shortAddr(pairAddress)}</small></span>
          <span><b>${fmt(ethers.formatEther(numNReserve), 4)} NUMN</b><small>${price} NUMN / ${symbol}</small></span>
        </button>`);
    }

    list.innerHTML = rows.join("");
    list.querySelectorAll(".pool-row").forEach(row => {
      row.addEventListener("click", () => {
        const token = row.dataset.token;
        $("poolToken").value = token;
        renderPool(token);
        document.querySelector('[data-view="poolsView"]')?.click();
      });
    });

    if (total > count) {
      list.insertAdjacentHTML("beforeend", `<div class="pool-more">Showing first ${count} of ${total} pools.</div>`);
    }
  } catch (e) {
    list.innerHTML = `<div class="pool-empty">Could not load pools: ${e.shortMessage || e.message}</div>`;
  }
}

async function refreshPoolOverview() {
  if (!provider) return;
  try {
    const f = new ethers.Contract(factory, FACTORY_ABI, provider);
    const total = await f.allPairsLength();
    const el = $("poolCount");
    if (el) el.textContent = `${total.toString()} pool${total === 1n ? "" : "s"}`;
    await renderPoolList();
  } catch (e) {
    const el = $("poolCount");
    if (el) el.textContent = "Pool data unavailable";
  }
}

async function renderPool(token) {
  if (!provider || !ethers.isAddress(token)) {
    $("poolCard")?.classList.add("hidden");
    return;
  }

  try {
    await assertContractAddress(token, "Token");
    const p = await readPool(token);

    if (!p) {
      $("poolCard")?.classList.add("hidden");
      setPoolStatus("No NUMN / token pool exists on-chain yet.", "");
      return;
    }

    $("poolCard").classList.remove("hidden");
    $("pairLink").textContent = shortAddr(p.pair);
    $("pairLink").href = explorerAddress(p.pair);
    $("reserveNumN").textContent = `${fmt(ethers.formatEther(p.numN), 6)} NUMN`;
    $("reserveToken").textContent = `${fmt(ethers.formatUnits(p.tokenReserve, p.decimals), 6)} ${p.symbol}`;
    $("lpSupply").textContent = fmt(ethers.formatEther(p.lpSupply), 6);
    $("poolPrice").textContent = p.tokenReserve > 0n
      ? `${fmt(ethers.formatEther(p.numN * 10n ** BigInt(p.decimals) / p.tokenReserve), 8)} NUMN / ${p.symbol}`
      : "—";
    setPoolStatus("Live on-chain pool data.", "ok");
  } catch (e) {
    $("poolCard")?.classList.add("hidden");
    setPoolStatus(cleanRpcError(e), "error");
  }
}
async function quoteSwap() {
  if (!provider) return;
  const token = $("token").value.trim();
  const amount = $("swapAmount").value.trim();
  if (!ethers.isAddress(token) || !amount || Number(amount) <= 0) {
    lastQuote = null;
    $("quoteOut").textContent = "—";
    $("minimumReceived").textContent = "—";
    return;
  }

  try {
    const m = await tokenMeta(token);
    const router = new ethers.Contract(nativeRouter, ROUTER_ABI, provider);
    let rawIn;
    let out;
    let outDecimals;

    if (swapMode === "buy") {
      rawIn = ethers.parseEther(amount);
      const net = netAfterPlatformFee(rawIn);
      out = await router.quote(net, nativeNUMN, token);
      outDecimals = m.dec;
      $("quoteOut").textContent = `${fmt(ethers.formatUnits(out, m.dec), 6)} ${m.symbol}`;
    } else {
      rawIn = ethers.parseUnits(amount, m.dec);
      const net = netAfterPlatformFee(rawIn);
      out = await router.quote(net, token, nativeNUMN);
      outDecimals = 18;
      $("quoteOut").textContent = `${fmt(ethers.formatEther(out), 6)} NUMN`;
    }

    const min = minAfterSlippage(out);
    $("minimumReceived").textContent =
      `${fmt(ethers.formatUnits(min, outDecimals), 6)} ${swapMode === "buy" ? m.symbol : "NUMN"}`;

    lastQuote = { out, min, meta: m };
  } catch (e) {
    lastQuote = null;
    $("quoteOut").textContent = "No quote";
    $("minimumReceived").textContent = "—";
  }
}

function setSwapMode(mode) {
  swapMode = mode;
  document.querySelectorAll(".mode-btn").forEach(b => b.classList.toggle("active", b.dataset.mode === mode));

  if (mode === "buy") {
    $("payLabel").textContent = "You pay";
    $("paySymbol").textContent = "NUMN";
    $("receiveLabel").textContent = "You receive";
    $("receiveSymbol").textContent = $("receiveSymbol").textContent || "TOKEN";
    $("swapAction").textContent = "Swap NUMN → Token";
    $("amountHint").textContent = "Native NUMN";
  } else {
    $("payLabel").textContent = "You pay";
    $("paySymbol").textContent = $("receiveSymbol").textContent || "TOKEN";
    $("receiveLabel").textContent = "You receive";
    $("receiveSymbol").textContent = "NUMN";
    $("swapAction").textContent = "Swap Token → NUMN";
    $("amountHint").textContent = "ERC-20 token amount";
  }
  quoteSwap();
}

async function executeSwap() {
  try {
    requireRouter();
    if (!signer) await connect();

    const token = $("token").value.trim();
    const amount = $("swapAmount").value.trim();
    if (!ethers.isAddress(token) || !amount || Number(amount) <= 0) {
      throw new Error("Enter a valid token address and amount.");
    }

    const m = await tokenMeta(token);
    const router = new ethers.Contract(nativeRouter, ROUTER_ABI, signer);

    if (swapMode === "buy") {
      const raw = ethers.parseEther(amount);
      const fee = feeFromAmount(raw);
      const net = raw - fee;
      const out = await router.quote(net, nativeNUMN, token);
      const min = minAfterSlippage(out);

      setStatus(`Confirm ${amount} NUMN swap in your wallet…`);
      const tx = await sendPreparedContractTx(
        router.swapExactNUMNForTokens,
        [min, token, user, deadline()],
        { value: raw },
        "NUMN → token swap"
      );
      setStatus(`Submitted: <a href="${explorerTx(tx.hash)}" target="_blank" rel="noopener">${shortAddr(tx.hash)}</a>`);
      await tx.wait();
    } else {
      const raw = ethers.parseUnits(amount, m.dec);
      const fee = feeFromAmount(raw);
      const net = raw - fee;
      const out = await router.quote(net, token, nativeNUMN);
      const min = minAfterSlippage(out);
      const tokenC = new ethers.Contract(token, ERC20_ABI, signer);
      const allowance = await tokenC.allowance(user, nativeRouter);

      if (allowance < raw) {
        setStatus(`Approve ${m.symbol} in your wallet…`);
        const approval = await sendPreparedContractTx(
          tokenC.approve,
          [nativeRouter, raw],
          {},
          `${m.symbol} approval`
        );
        await approval.wait();
      }

      setStatus(`Confirm ${m.symbol} → NUMN swap in your wallet…`);
      const tx = await sendPreparedContractTx(
        router.swapExactTokensForNUMN,
        [raw, min, token, user, deadline()],
        {},
        `${m.symbol} → NUMN swap`
      );
      setStatus(`Submitted: <a href="${explorerTx(tx.hash)}" target="_blank" rel="noopener">${shortAddr(tx.hash)}</a>`);
      await tx.wait();
    }

    setStatus("Swap confirmed on Numen Mainnet.", "ok");
    await refreshBalances();
    await refreshTokenBalance();
    await renderPool(token);
    await quoteSwap();
  } catch (e) {
    setStatus(e.shortMessage || e.message, "error");
  }
}


async function syncAfterTransaction(targetBlock = null) {
  if (!provider) return;

  // Force a fresh latest-block read so post-transaction state is not displayed
  // from a stale block.
  for (let i = 0; i < 12; i++) {
    try {
      const b = await provider.getBlockNumber();
      if (targetBlock == null || BigInt(b) >= BigInt(targetBlock)) return;
    } catch {}
    await new Promise(r => setTimeout(r, 1000));
  }
}

async function assertContractAddress(address, label) {
  if (!ethers.isAddress(address)) {
    throw new Error(`${label} is not a valid address.`);
  }
  const code = await provider.getCode(address);
  if (!code || code === "0x") {
    throw new Error(`${label} has no contract code on Numen Mainnet.`);
  }
}

function cleanRpcError(error) {
  const raw = String(
    error?.reason ||
    error?.shortMessage ||
    error?.message ||
    error?.data?.message ||
    error ||
    "Unknown RPC error"
  );

  const reason = raw.match(/execution reverted(?::\\s*)?([A-Z0-9_ -]+)/i)?.[1]?.trim();
  const code = (reason || raw).toUpperCase();

  const known = {
    PAIR: "No liquidity pool exists for this token pair.",
    LIQUIDITY: "The pool has insufficient liquidity for this quote.",
    LIQUIDITY_MIN: "The supplied liquidity is below the minimum required.",
    SLIPPAGE: "Price moved beyond your selected slippage limit.",
    EXPIRED: "Transaction deadline expired. Please retry.",
    TOKEN: "Token transferFrom failed. Check balance and allowance.",
    FEE: "Platform-fee transfer failed.",
    WNUMN: "WNUMN transfer failed.",
    NUMN_TRANSFER: "Native NUMN transfer failed.",
    LP: "LP-token transfer failed. Check LP balance and allowance.",
    INSUFFICIENT: "Pool liquidity is insufficient for this operation.",
    BAD_RESERVE: "Pool reserves are invalid or not initialized.",
    NO_LIQUIDITY: "The pool has no usable liquidity yet.",
    BAD_TOKEN: "Invalid token address for this pool.",
    BAD_INPUT: "Invalid transaction parameters."
  };

  for (const [key, message] of Object.entries(known)) {
    if (code.includes(key)) return message;
  }

  if (/user rejected|user denied|ACTION_REJECTED/i.test(raw)) {
    return "Transaction was rejected in the wallet.";
  }
  if (/insufficient funds/i.test(raw)) {
    return "Insufficient NUMN to cover the transaction and network fee.";
  }
  if (/estimate gas|cannot estimate gas|UNPREDICTABLE_GAS_LIMIT/i.test(raw)) {
    return "Numen RPC could not estimate this transaction. The DEX blocked the request instead of sending an unsafe gas limit.";
  }

  if (/execution reverted/i.test(raw)) {
    return `Numen rejected the contract call. ${reason || "Check the selected token, pool, allowance, and router."}`;
  }

  return raw;
}

async function factoryGetNativePair(token) {
  const f = new ethers.Contract(factory, FACTORY_ABI, provider);
  try {
    return await f.getPair(nativeNUMN, token);
  } catch (firstError) {
    // Factory stores both directions. A second read also helps with RPC/provider
    // implementations that intermittently fail a particular eth_call.
    try {
      return await f.getPair(token, nativeNUMN);
    } catch {
      throw new Error(cleanRpcError(firstError));
    }
  }
}

async function getLivePair(token) {
  if (!provider || !ethers.isAddress(token)) return ethers.ZeroAddress;

  try {
    const pair = await factoryGetNativePair(token);
    if (pair && pair !== ethers.ZeroAddress) {
      recentPairs.set(token.toLowerCase(), pair);
      return pair;
    }
    return recentPairs.get(token.toLowerCase()) || ethers.ZeroAddress;
  } catch (error) {
    // Never show a raw "require(false)" RPC error in the normal pool UI.
    // A confirmed receipt-derived pair remains usable during an RPC read hiccup.
    const cached = recentPairs.get(token.toLowerCase());
    if (cached) return cached;
    throw error;
  }
}
async function ensurePair(token) {
  let pair = await getLivePair(token);
  if (pair !== ethers.ZeroAddress) return pair;

  // Make Add Liquidity safe: don't send a transaction that is guaranteed to
  // revert with PAIR. Create the real pair first.
  pair = await createPairForLiquidity(token);
  return pair;
}

async function createPairForLiquidity(token) {
  const router = new ethers.Contract(nativeRouter, ROUTER_ABI, signer);

  setLiqStatus("No pool exists yet. Confirm real pool creation in your wallet…");

  const tx = await sendPreparedContractTx(
    router.createNativePair,
    [token],
    {},
    "Pool creation"
  );
  setLiqStatus(
    `Pool creation submitted: <a href="${explorerTx(tx.hash)}" target="_blank" rel="noopener">${shortAddr(tx.hash)}</a>`
  );

  const receipt = await tx.wait();
  if (!receipt || (receipt.status !== 1n && receipt.status !== 1)) {
    throw new Error("Pool creation transaction reverted.");
  }

  let pair = null;
  for (const log of receipt.logs || []) {
    try {
      const parsed = router.interface.parseLog(log);
      if (parsed && parsed.name === "PairCreated") {
        pair = parsed.args.pair;
        break;
      }
    } catch {}
  }

  if (!pair) {
    await syncAfterTransaction(receipt.blockNumber);
    pair = await factoryGetNativePair(token);
  }

  if (!pair || pair === ethers.ZeroAddress) {
    throw new Error("Pool creation confirmed but no pair was returned by the Factory.");
  }

  recentPairs.set(token.toLowerCase(), pair);
  await syncAfterTransaction(receipt.blockNumber);
  return pair;
}

async function createPair() {
  try {
    requireRouter();
    if (!signer) await connect();

    const token = $("poolToken").value.trim() || $("token").value.trim();

    if (!ethers.isAddress(token)) {
      throw new Error("Enter a complete valid ERC-20 token contract address.");
    }

    if (token.toLowerCase() === nativeNUMN.toLowerCase()) {
      throw new Error("NUMN itself is the native asset.");
    }

    const readFactory = new ethers.Contract(factory, FACTORY_ABI, provider);
    const existing = await factoryGetNativePair(token);

    if (existing !== ethers.ZeroAddress) {
      recentPairs.set(token.toLowerCase(), existing);
      setPoolStatus(`Pool already exists: ${shortAddr(existing)}`, "ok");
      $("poolToken").value = token;
      await syncAfterTransaction();
      await renderPool(token);
      await loadLiquidityInfo();
      return existing;
    }

    const router = new ethers.Contract(nativeRouter, ROUTER_ABI, signer);

    setPoolStatus("Confirm pool creation in your wallet…");

    const tx = await sendPreparedContractTx(
    router.createNativePair,
    [token],
    {},
    "Pool creation"
  );

    setPoolStatus(
      `Submitted: <a href="${explorerTx(tx.hash)}" target="_blank" rel="noopener">${shortAddr(tx.hash)}</a>`
    );

    const receipt = await tx.wait();

    if (!receipt || receipt.status !== 1n && receipt.status !== 1) {
      throw new Error("Pool creation transaction reverted.");
    }

    // Prefer the router's PairCreated event from the actual receipt.
    let pairAddress = null;
    for (const log of receipt.logs || []) {
      try {
        const parsed = router.interface.parseLog(log);
        if (parsed && parsed.name === "PairCreated") {
          pairAddress = parsed.args.pair;
          break;
        }
      } catch {}
      try {
        const parsedFactory = new ethers.Interface(FACTORY_ABI).parseLog(log);
        if (parsedFactory && parsedFactory.name === "PairCreated") {
          pairAddress = parsedFactory.args.pair;
          break;
        }
      } catch {}
    }

    // Fallback to the factory state after the confirmed transaction.
    if (!pairAddress) {
      await syncAfterTransaction(receipt.blockNumber);
      pairAddress = await factoryGetNativePair(token);
    }

    if (!pairAddress || pairAddress === ethers.ZeroAddress) {
      throw new Error(
        "Transaction was confirmed, but the Factory did not return a pair address. Refresh the page and verify the transaction before adding liquidity."
      );
    }

    recentPairs.set(token.toLowerCase(), pairAddress);
    $("poolToken").value = token;

    setPoolStatus(
      `Pool created on-chain: <a href="${explorerAddress(pairAddress)}" target="_blank" rel="noopener">${shortAddr(pairAddress)}</a>`,
      "ok"
    );

    await syncAfterTransaction(receipt.blockNumber);
    await refreshPoolOverview();
    await renderPool(token);
    await loadLiquidityInfo();

    return pairAddress;
  } catch (e) {
    setPoolStatus(e.shortMessage || e.message, "error");
    throw e;
  }
}

async function addLiquidity() {
  try {
    requireRouter();
    if (!signer) await connect();

    const token = $("liqToken").value.trim();
    const numNText = $("liqNumN").value.trim();
    const tokenText = $("liqTokenAmount").value.trim();

    if (!ethers.isAddress(token)) {
      throw new Error("Enter a complete valid ERC-20 token contract address.");
    }
    if (!numNText || !tokenText) {
      throw new Error("Enter NUMN amount and token amount.");
    }

    const rawNumN = ethers.parseEther(numNText);
    if (rawNumN <= 0n) throw new Error("NUMN amount must be greater than zero.");

    const m = await tokenMeta(token);
    const rawToken = ethers.parseUnits(tokenText, m.dec);
    if (rawToken <= 0n) throw new Error("Token amount must be greater than zero.");

    // IMPORTANT: never submit addLiquidityNUMN while the pair is absent.
    const pair = await ensurePair(token);

    const tokenC = new ethers.Contract(token, ERC20_ABI, signer);
    const allowance = await tokenC.allowance(user, nativeRouter);

    if (allowance < rawToken) {
      setLiqStatus(`Approve ${m.symbol} for liquidity…`);
      const a = await sendPreparedContractTx(
        tokenC.approve,
        [nativeRouter, rawToken],
        {},
        `${m.symbol} liquidity approval`
      );
      await a.wait();
    }

    const router = new ethers.Contract(nativeRouter, ROUTER_ABI, signer);

    // Simulate the exact transaction before asking the wallet to sign it.
    try {
      await router.addLiquidityNUMN.staticCall(
        token, rawToken, 0, user, deadline(), { value: rawNumN }
      );
    } catch (e) {
      throw new Error(
        `On-chain liquidity precheck failed: ${e.shortMessage || e.reason || e.message}`
      );
    }

    setLiqStatus(
      `Pool ${shortAddr(pair)} is live. Confirm liquidity transaction in your wallet…`
    );

    const tx = await sendPreparedContractTx(
      router.addLiquidityNUMN,
      [token, rawToken, 0, user, deadline()],
      { value: rawNumN },
      "Native NUMN liquidity"
    );

    setLiqStatus(
      `Submitted: <a href="${explorerTx(tx.hash)}" target="_blank" rel="noopener">${shortAddr(tx.hash)}</a>`
    );

    const receipt = await tx.wait();
    if (!receipt || (receipt.status !== 1n && receipt.status !== 1)) {
      throw new Error("Liquidity transaction reverted.");
    }

    setLiqStatus("Liquidity added on-chain.", "ok");

    await syncAfterTransaction(receipt.blockNumber);
    await refreshBalances();
    await refreshTokenBalance();
    await refreshPoolOverview();
    await renderPool(token);
    await loadLiquidityInfo();
  } catch (e) {
    setLiqStatus(e.shortMessage || e.message, "error");
  }
}

async function loadLiquidityInfo() {
  if (!provider || !user) {
    $("lpBalance").textContent = "Connect wallet";
    $("pairForRemove").textContent = "—";
    return;
  }

  const token = $("liqToken").value.trim();

  if (!ethers.isAddress(token)) {
    $("lpBalance").textContent = "Enter token";
    $("pairForRemove").textContent = "—";
    return;
  }

  try {
    const p = await readPool(token);

    if (!p) {
      $("lpBalance").textContent = "No pool";
      $("pairForRemove").textContent = "—";
      return;
    }

    const pair = new ethers.Contract(p.pair, PAIR_ABI, provider);
    const lp = await pair.balanceOf(user);

    $("lpBalance").textContent =
      `${fmt(ethers.formatEther(lp), 6)} NLP`;

    $("pairForRemove").textContent =
      shortAddr(p.pair);

    if (lp === 0n) {
      setLiqStatus(
        `Pool exists (${shortAddr(p.pair)}), but this wallet has no LP tokens.`,
        ""
      );
    } else {
      setLiqStatus(
        `Live LP position: ${fmt(ethers.formatEther(lp), 6)} NLP.`,
        "ok"
      );
    }
  } catch (e) {
    $("lpBalance").textContent = "Read error";
    $("pairForRemove").textContent = "—";
    setLiqStatus(
      e.shortMessage || e.message,
      "error"
    );
  }
}

async function removeLiquidity() {
  try {
    requireRouter();
    if (!signer) await connect();

    const token = $("liqToken").value.trim();
    const lpText = $("removeLp").value.trim();

    if (!ethers.isAddress(token)) {
      throw new Error("Enter a complete valid ERC-20 token contract address.");
    }
    if (!lpText) {
      throw new Error("Enter LP amount.");
    }

    const p = await readPool(token);
    if (!p) throw new Error("No on-chain pool exists for this token.");

    const lpRaw = ethers.parseUnits(lpText, 18);
    if (lpRaw <= 0n) throw new Error("LP amount must be greater than zero.");

    const pair = new ethers.Contract(p.pair, PAIR_ABI, signer);
    const currentLp = await pair.balanceOf(user);

    if (currentLp < lpRaw) {
      throw new Error(
        `Insufficient LP balance. Your wallet has ${ethers.formatEther(currentLp)} NLP.`
      );
    }

    const allowance = await pair.allowance(user, nativeRouter);

    if (allowance < lpRaw) {
      setLiqStatus("Approve LP tokens in your wallet…");
      const a = await sendPreparedContractTx(
        pair.approve,
        [nativeRouter, lpRaw],
        {},
        "LP approval"
      );
      await a.wait();
    }

    const router = new ethers.Contract(nativeRouter, ROUTER_ABI, signer);

    try {
      await router.removeLiquidityNUMN.staticCall(
        token, lpRaw, 0, 0, user, deadline()
      );
    } catch (e) {
      throw new Error(
        `On-chain removal precheck failed: ${e.shortMessage || e.reason || e.message}`
      );
    }

    setLiqStatus("Confirm liquidity removal in your wallet…");

    const tx = await sendPreparedContractTx(
      router.removeLiquidityNUMN,
      [token, lpRaw, 0, 0, user, deadline()],
      {},
      "Liquidity removal"
    );

    setLiqStatus(
      `Submitted: <a href="${explorerTx(tx.hash)}" target="_blank" rel="noopener">${shortAddr(tx.hash)}</a>`
    );

    const receipt = await tx.wait();

    if (!receipt || (receipt.status !== 1n && receipt.status !== 1)) {
      throw new Error("Liquidity removal transaction reverted.");
    }

    setLiqStatus("Liquidity removed on-chain.", "ok");

    await syncAfterTransaction(receipt.blockNumber);
    await refreshBalances();
    await refreshTokenBalance();
    await refreshPoolOverview();
    await renderPool(token);
    await loadLiquidityInfo();
  } catch (e) {
    setLiqStatus(e.shortMessage || e.message, "error");
  }
}

async function init() {
  $("routerAddress").textContent = shortAddr(nativeRouter);
  $("routerLink").href = explorerAddress(nativeRouter);
  $("factoryLink").href = explorerAddress(factory);
  $("feeLink").href = explorerAddress(feeRecipient);
  $("networkBadge").textContent = `${chainName} • ${chainId}`;

  if (!routerReady()) {
    setStatus("Native NUMN router is not configured.", "error");
  }

  // Read-only provider: Pools/Liquidity can load without connecting a wallet.
  try {
    provider = new ethers.JsonRpcProvider(
      rpc,
      { name: chainName.toLowerCase().replace(/\s+/g, "-"), chainId },
      { staticNetwork: true, batchMaxCount: 1 }
    );
    await refreshPoolOverview();
  } catch (e) {
    setPoolStatus(`RPC read error: ${e.shortMessage || e.message}`, "error");
  }

  // Main navigation — this was missing, so Pools/Liquidity tabs never activated.
  document.querySelectorAll(".navtab").forEach(tab => {
    tab.addEventListener("click", async () => {
      document.querySelectorAll(".navtab").forEach(t => t.classList.remove("active"));
      document.querySelectorAll(".view").forEach(v => v.classList.remove("active"));
      tab.classList.add("active");
      const view = $(tab.dataset.view);
      if (view) view.classList.add("active");
      if (tab.dataset.view === "poolsView") await refreshPoolOverview();
      if (tab.dataset.view === "liqView") await loadLiquidityInfo();
    });
  });

  document.querySelectorAll(".mode-btn").forEach(b => {
    b.addEventListener("click", () => setSwapMode(b.dataset.mode));
  });

  $("connect").addEventListener("click", async () => {
    try { await connect(); } catch (e) { setStatus(e.shortMessage || e.message, "error"); }
  });

  $("swapAction").addEventListener("click", executeSwap);
  $("createPool").addEventListener("click", createPair);
  $("addLiquidity").addEventListener("click", addLiquidity);
  $("removeLiquidity").addEventListener("click", removeLiquidity);

  $("swapAmount").addEventListener("input", quoteSwap);
  $("token").addEventListener("input", async () => {
    await refreshTokenBalance();
    await quoteSwap();
  });
  $("slippage").addEventListener("change", quoteSwap);
  $("poolToken").addEventListener("input", () => renderPool($("poolToken").value.trim()));
  $("poolToken").addEventListener("change", () => renderPool($("poolToken").value.trim()));
  $("refreshPool").addEventListener("click", async () => {
    await refreshPoolOverview();
    await renderPool($("poolToken").value.trim());
  });
  $("liqToken").addEventListener("input", loadLiquidityInfo);
  $("liqToken").addEventListener("change", loadLiquidityInfo);
  $("loadLiq").addEventListener("click", loadLiquidityInfo);
  $("removeLpMax").addEventListener("click", async () => {
    if (!provider || !user) return;
    const token = $("liqToken").value.trim();
    if (!ethers.isAddress(token)) return;
    try {
      const p = await readPool(token);
      if (!p) return;
      const pair = new ethers.Contract(p.pair, PAIR_ABI, provider);
      const lp = await pair.balanceOf(user);
      $("removeLp").value = ethers.formatEther(lp);
    } catch {}
  });

  $("buyMax").addEventListener("click", async () => {
    if (!provider || !user) return;
    const b = await provider.getBalance(user);
    $("swapAmount").value = ethers.formatEther(b * 98n / 100n);
    quoteSwap();
  });

  $("tokenMax").addEventListener("click", async () => {
    if (!provider || !user) return;
    const token = $("token").value.trim();
    if (!ethers.isAddress(token)) return;
    try {
      const m = await tokenMeta(token);
      const b = await m.c.balanceOf(user);
      $("swapAmount").value = ethers.formatUnits(b, m.dec);
      quoteSwap();
    } catch {}
  });

  const eth = await getInjectedProviderAsync();
  if (eth?.on) {
    eth.on("accountsChanged", async (accounts) => {
      if (!accounts || !accounts.length) {
        signer = null;
        user = null;
        $("connect").textContent = "Connect Wallet";
        $("connect").classList.remove("connected");
        $("walletAddress").textContent = "Not connected";
        setStatus("Wallet disconnected.", "");
        return;
      }
      try {
        await connect();
      } catch (e) {
        setStatus(walletErrorMessage(e), "error");
      }
    });

    eth.on("chainChanged", async () => {
      try {
        await connect();
      } catch (e) {
        setStatus(walletErrorMessage(e), "error");
      }
    });
  }
}

init();
