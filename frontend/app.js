const { chainId, chainName, rpc, explorer, factory, nativeNUMN, nativeRouter, feeRecipient, platformFeeBps, ammFeeBps } = DEX_CONFIG;

const FACTORY_ABI = [
  "function createPair(address,address) returns(address)",
  "function getPair(address,address) view returns(address)",
  "function allPairsLength() view returns(uint256)",
  "function allPairs(uint256) view returns(address)"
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
  "function balanceOf(address) view returns(uint256)",
  "function allowance(address,address) view returns(uint256)",
  "function approve(address,uint256) returns(bool)"
];

let provider = null;
let signer = null;
let user = null;
let swapMode = "buy";
let lastQuote = null;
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
  window.dispatchEvent(new Event("eip6963:requestProvider"));
}

function getInjectedProvider() {
  if (injectedProvider) return injectedProvider;

  if (discoveredWallets.length) {
    const preferred = discoveredWallets.find(x =>
      /brave|metamask/i.test(`${x.info?.name || ""} ${x.info?.rdns || ""}`)
    );
    injectedProvider = (preferred || discoveredWallets[0]).provider;
    return injectedProvider;
  }

  if (window.ethereum) {
    if (Array.isArray(window.ethereum.providers) && window.ethereum.providers.length) {
      const preferred = window.ethereum.providers.find(p =>
        /brave|metamask/i.test(`${p?.providerInfo?.name || ""} ${p?.providerInfo?.rdns || ""}`)
      );
      injectedProvider = preferred || window.ethereum.providers[0];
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
  const eth = getInjectedProvider();

  if (!eth) {
    throw new Error(
      "No wallet provider detected. Open dex.meerugroup.in in Brave Wallet/MetaMask wallet browser, or enable the wallet's dApp provider."
    );
  }

  injectedProvider = eth;
  const wallet = new ethers.BrowserProvider(eth, "any");

  try {
    // Explicitly request accounts so the wallet popup opens.
    await eth.request({ method: "eth_requestAccounts" });
  } catch (e) {
    throw new Error(walletErrorMessage(e));
  }

  provider = wallet;
  let network = await provider.getNetwork();

  if (Number(network.chainId) !== chainId) {
    try {
      await eth.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: "0x" + chainId.toString(16) }]
      });
    } catch (e) {
      // 4902 means the chain is not yet configured in the wallet.
      if (e?.code === 4902 || e?.data?.originalError?.code === 4902) {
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

    network = await provider.getNetwork();
  }

  if (Number(network.chainId) !== chainId) {
    throw new Error(
      `Wrong network. Wallet is on Chain ID ${network.chainId}; Numen Mainnet requires ${chainId}.`
    );
  }

  try {
    signer = await provider.getSigner();
    user = await signer.getAddress();
  } catch (e) {
    throw new Error(walletErrorMessage(e));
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
  if (!ethers.isAddress(token)) throw new Error("Enter a valid ERC-20 token address.");
  const f = new ethers.Contract(factory, FACTORY_ABI, provider);
  const pair = await f.getPair(nativeNUMN, token);
  if (pair === ethers.ZeroAddress) return null;

  const p = new ethers.Contract(pair, PAIR_ABI, provider);
  const [t0, t1, reserves, total] = await Promise.all([
    p.token0(), p.token1(), p.getReserves(), p.totalSupply()
  ]);
  const m = await tokenMeta(token);
  const nativeFirst = t0.toLowerCase() === nativeNUMN.toLowerCase();
  const nativeReserve = nativeFirst ? reserves[0] : reserves[1];
  const tokenReserve = nativeFirst ? reserves[1] : reserves[0];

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
      list.innerHTML = `<div class="pool-empty"><b>No pools yet</b><span>Create the first NUMN / ERC-20 pool above.</span></div>`;
      return;
    }

    const count = Math.min(total, 50);
    const rows = [];
    for (let i = 0; i < count; i++) {
      const pairAddress = await f.allPairs(i);
      const pair = new ethers.Contract(pairAddress, PAIR_ABI, provider);
      const [t0, t1, reserves] = await Promise.all([pair.token0(), pair.token1(), pair.getReserves()]);
      const tokenAddress = t0.toLowerCase() === nativeNUMN.toLowerCase() ? t1 : t0;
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
    const p = await readPool(token);
    if (!p) {
      $("poolCard").classList.add("hidden");
      setPoolStatus("No NUMN / token pool exists yet.", "");
      return;
    }

    $("poolCard").classList.remove("hidden");
    $("pairLink").textContent = shortAddr(p.pair);
    $("pairLink").href = explorerAddress(p.pair);
    $("reserveNumN").textContent = `${fmt(ethers.formatEther(p.numN), 6)} NUMN`;
    $("reserveToken").textContent = `${fmt(ethers.formatUnits(p.tokenReserve, p.decimals), 6)} ${p.symbol}`;
    $("lpSupply").textContent = fmt(ethers.formatEther(p.lpSupply), 6);
    $("poolPrice").textContent = p.numN > 0n
      ? `${fmt(ethers.formatEther(p.numN * 10n ** BigInt(p.decimals) / p.tokenReserve), 8)} NUMN / ${p.symbol}`
      : "—";
    setPoolStatus("Live on-chain pool data.", "ok");
  } catch (e) {
    setPoolStatus(e.shortMessage || e.message, "error");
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
      const tx = await router.swapExactNUMNForTokens(
        min, token, user, deadline(), { value: raw }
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
        const approval = await tokenC.approve(nativeRouter, raw);
        await approval.wait();
      }

      setStatus(`Confirm ${m.symbol} → NUMN swap in your wallet…`);
      const tx = await router.swapExactTokensForNUMN(
        raw, min, token, user, deadline()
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

async function createPair() {
  try {
    requireRouter();
    if (!signer) await connect();

    const token = $("poolToken").value.trim() || $("token").value.trim();
    if (!ethers.isAddress(token)) throw new Error("Enter a valid ERC-20 token address.");
    if (token.toLowerCase() === nativeNUMN.toLowerCase()) throw new Error("NUMN itself is the native asset.");

    const f = new ethers.Contract(factory, FACTORY_ABI, provider);
    const existing = await f.getPair(nativeNUMN, token);
    if (existing !== ethers.ZeroAddress) {
      setPoolStatus(`Pool already exists: ${shortAddr(existing)}`, "ok");
      await renderPool(token);
      return;
    }

    const router = new ethers.Contract(nativeRouter, ROUTER_ABI, signer);
    setPoolStatus("Confirm pool creation in your wallet…");
    const tx = await router.createPair(token);
    setPoolStatus(`Submitted: <a href="${explorerTx(tx.hash)}" target="_blank" rel="noopener">${shortAddr(tx.hash)}</a>`);
    await tx.wait();
    setPoolStatus("NUMN / token pool created on-chain.", "ok");
    await refreshPoolOverview();
    await renderPool(token);
  } catch (e) {
    setPoolStatus(e.shortMessage || e.message, "error");
  }
}

async function addLiquidity() {
  try {
    requireRouter();
    if (!signer) await connect();

    const token = $("liqToken").value.trim();
    const numNText = $("liqNumN").value.trim();
    const tokenText = $("liqTokenAmount").value.trim();
    if (!ethers.isAddress(token) || !numNText || !tokenText) {
      throw new Error("Enter token, NUMN amount and token amount.");
    }

    const m = await tokenMeta(token);
    const rawToken = ethers.parseUnits(tokenText, m.dec);
    const rawNumN = ethers.parseEther(numNText);
    const tokenC = new ethers.Contract(token, ERC20_ABI, signer);
    const allowance = await tokenC.allowance(user, nativeRouter);

    if (allowance < rawToken) {
      setLiqStatus(`Approve ${m.symbol} for liquidity…`);
      const a = await tokenC.approve(nativeRouter, rawToken);
      await a.wait();
    }

    const router = new ethers.Contract(nativeRouter, ROUTER_ABI, signer);
    setLiqStatus("Confirm liquidity transaction in your wallet…");

    const tx = await router.addLiquidityNUMN(
      token, rawToken, 0, user, deadline(), { value: rawNumN }
    );

    setLiqStatus(`Submitted: <a href="${explorerTx(tx.hash)}" target="_blank" rel="noopener">${shortAddr(tx.hash)}</a>`);
    await tx.wait();
    setLiqStatus("Liquidity added on-chain.", "ok");

    await refreshBalances();
    await renderPool(token);
    await loadLiquidityInfo();
  } catch (e) {
    setLiqStatus(e.shortMessage || e.message, "error");
  }
}

async function loadLiquidityInfo() {
  if (!provider || !user) return;
  const token = $("liqToken").value.trim();
  if (!ethers.isAddress(token)) return;

  try {
    const p = await readPool(token);
    if (!p) {
      $("lpBalance").textContent = "No pool";
      $("pairForRemove").textContent = "—";
      return;
    }
    const pair = new ethers.Contract(p.pair, PAIR_ABI, provider);
    const lp = await pair.balanceOf(user);
    $("lpBalance").textContent = `${fmt(ethers.formatEther(lp), 6)} NLP`;
    $("pairForRemove").textContent = shortAddr(p.pair);
  } catch {
    $("lpBalance").textContent = "—";
  }
}

async function removeLiquidity() {
  try {
    requireRouter();
    if (!signer) await connect();

    const token = $("liqToken").value.trim();
    const lpText = $("removeLp").value.trim();
    if (!ethers.isAddress(token) || !lpText) throw new Error("Enter token and LP amount.");

    const p = await readPool(token);
    if (!p) throw new Error("Pool does not exist.");

    const lpRaw = ethers.parseUnits(lpText, 18);
    const pair = new ethers.Contract(p.pair, PAIR_ABI, signer);
    const allowance = await pair.allowance(user, nativeRouter).catch(() => 0n);

    if (allowance < lpRaw) {
      setLiqStatus("Approve LP tokens in your wallet…");
      const a = await pair.approve(nativeRouter, lpRaw);
      await a.wait();
    }

    const router = new ethers.Contract(nativeRouter, ROUTER_ABI, signer);
    setLiqStatus("Confirm liquidity removal in your wallet…");

    const tx = await router.removeLiquidityNUMN(
      token, lpRaw, 0, 0, user, deadline()
    );

    setLiqStatus(`Submitted: <a href="${explorerTx(tx.hash)}" target="_blank" rel="noopener">${shortAddr(tx.hash)}</a>`);
    await tx.wait();
    setLiqStatus("Liquidity removed on-chain.", "ok");

    await refreshBalances();
    await refreshTokenBalance();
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
      { staticNetwork: true }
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

  const eth = getInjectedProvider();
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
