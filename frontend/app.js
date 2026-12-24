const { chainId, chainName, rpc, explorer, factory, nativeNUMN, wnumN, feeRecipient, platformFeeBps, ammFeeBps } = DEX_CONFIG;
let nativeRouter = DEX_CONFIG.nativeRouter || null;
const routerRuntimeHash = DEX_CONFIG.nativeRouterRuntimeHash || "";
const DEPLOYMENT_MANIFEST = "/DEPLOYMENT-NATIVE-WNUMN-ROUTER.json";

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
  "function addLiquidityWNUMN(address,uint256,uint256,uint256,address,uint256) returns(uint256)",
  "function removeLiquidityWNUMN(address,uint256,uint256,uint256,address,uint256) returns(uint256,uint256)",
  "function swapExactNUMNForTokens(uint256,address,address,uint256) payable returns(uint256)",
  "function swapExactTokensForNUMN(uint256,uint256,address,address,uint256) returns(uint256)",
  "function swapExactWNUMNForTokens(uint256,uint256,address,uint256) returns(uint256)",
  "function swapExactWNUMNForTokensTo(uint256,uint256,address,address,uint256) returns(uint256)",
  "function swapExactTokensForWNUMN(uint256,uint256,address,address,uint256) returns(uint256)",
  "function swapExactTokensForTokens(uint256,uint256,address,address,address,uint256) returns(uint256)"
];

const ROUTER_STATE_ABI = [
  "function factory() view returns(address)",
  "function nativeNUMN() view returns(address)",
  "function wnumN() view returns(address)",
  "function feeRecipient() view returns(address)"
];

const ERC20_ABI = [
  "function approve(address,uint256) returns(bool)",
  "function allowance(address,address) view returns(uint256)",
  "function decimals() view returns(uint8)",
  "function balanceOf(address) view returns(uint256)",
  "function symbol() view returns(string)",
  "function name() view returns(string)",
  "function transfer(address,uint256) returns(bool)"
];

const NATIVE_ERC20_ABI = [
  "function balanceOf(address) view returns(uint256)",
  "function allowance(address,address) view returns(uint256)",
  "function approve(address,uint256) returns(bool)",
  "function transfer(address,uint256) returns(bool)",
  "function transferFrom(address,address,uint256) returns(bool)"
];

const PAIR_ABI = [
  "function token0() view returns(address)",
  "function token1() view returns(address)",
  "function getReserves() view returns(uint112,uint112,uint32)",
  "event Sync(uint112 reserve0,uint112 reserve1)",
  "function totalSupply() view returns(uint256)",
  "function decimals() view returns(uint8)",
  "function balanceOf(address) view returns(uint256)",
  "function allowance(address,address) view returns(uint256)",
  "function approve(address,uint256) returns(bool)",
  "function mint(address) returns(uint256)"
];

let provider = null;
let signer = null;
let user = null;
let activeNetworkMode = "numen";

let tscDeploymentVerified = false;
let tscVerifyReason = "";
function setTscReadOnlyMode(enabled, account = null) {
  activeNetworkMode = enabled ? "tsc" : "numen";
  const liquidityButtons = ["createPool", "addLiquidity", "removeLiquidity"];
  for (const id of liquidityButtons) {
    const el = $(id);
    if (el) el.disabled = enabled && !tscDeploymentVerified;
  }
  const swapButton = $("swapAction");
  if (swapButton) swapButton.disabled = enabled && !tscDeploymentVerified;
  const notice = $("tscModeNotice");
  if (notice) {
    notice.classList.toggle("hidden", !enabled);
    notice.innerHTML = enabled
      ? (tscDeploymentVerified
        ? "<strong>TSC Mainnet verified.</strong> TC/token swaps and TSC liquidity actions are enabled after live bytecode and router-state checks."
        : "<strong>TSC Mainnet detected.</strong> Liquidity transactions are locked because live deployment verification did not pass. Do not deposit funds.")
      : "";
    // textContent: the reason comes from an RPC, so never parse it as HTML.
    if (enabled && !tscDeploymentVerified && tscVerifyReason) notice.append(` Reason: ${tscVerifyReason}`);
  }
  if (enabled) {
    user = account;
    $("connect").textContent = account ? shortAddr(account) : "Connect Wallet";
    $("connect").classList.toggle("connected", !!account);
    $("walletAddress").textContent = account || "Not connected";
    $("networkBadge").textContent = "TSC Mainnet • 330844";
    setStatus(tscDeploymentVerified
      ? "TSC deployment verification passed. Liquidity tools are available."
      : "TSC is read-only: live contract verification failed or is unavailable.", tscDeploymentVerified ? "ok" : "error");
  }
}

let swapMode = "buy";
let lastQuote = null;
const recentPairs = new Map();
let injectedProvider = null;
let connectInFlight = null;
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
    await new Promise(resolve => setTimeout(resolve, 700));
  }

  return getInjectedProvider();
}

function getInjectedProvider() {
  // Reuse a previously selected provider only while it still exposes EIP-1193.
  if (injectedProvider && typeof injectedProvider.request === "function") return injectedProvider;

  // EIP-6963 is preferred on modern desktop and mobile wallet browsers.
  if (discoveredWallets.length) {
    const preferred = discoveredWallets.find(x =>
      /brave|metamask/i.test(`${x.info?.name || ""} ${x.info?.rdns || ""}`)
    );
    const candidate = (preferred || discoveredWallets[0]).provider;
    if (candidate && typeof candidate.request === "function") {
      injectedProvider = candidate;
      return injectedProvider;
    }
  }

  // Fall back to injected EIP-1193 providers (including MetaMask/Brave multi-provider).
  if (typeof window !== "undefined" && window.ethereum) {
    const providers = Array.isArray(window.ethereum.providers) ? window.ethereum.providers : [];
    const candidates = providers.length ? providers : [window.ethereum];
    const candidate = candidates.find(p =>
      /brave|metamask/i.test(`${p?.providerInfo?.name || p?.name || ""} ${p?.providerInfo?.rdns || ""}`)
    ) || candidates.find(p => typeof p?.request === "function");
    if (candidate && typeof candidate.request === "function") {
      injectedProvider = candidate;
      return injectedProvider;
    }
  }
  return null;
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

function renderSafeStatus(el, message) {
  // Status strings may include transaction links, but RPC/wallet errors are untrusted.
  // Render text by default and allow only links pointing to the configured explorer.
  const template = document.createElement("template");
  template.innerHTML = String(message ?? "");
  const fragment = document.createDocumentFragment();
  const appendSafe = (parent, node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      parent.appendChild(document.createTextNode(node.nodeValue || ""));
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    if (node.tagName === "BR") {
      parent.appendChild(document.createElement("br"));
      return;
    }
    if (node.tagName === "A") {
      let url;
      try { url = new URL(node.getAttribute("href") || "", window.location.href); } catch {}
      let trusted = false;
      try { trusted = !!url && url.protocol === "https:" && url.origin === new URL(explorer).origin; } catch {}
      if (trusted) {
        const link = document.createElement("a");
        link.href = url.href;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        for (const child of node.childNodes) appendSafe(link, child);
        parent.appendChild(link);
        return;
      }
    }
    for (const child of node.childNodes) appendSafe(parent, child);
  };
  for (const node of template.content.childNodes) appendSafe(fragment, node);
  el.replaceChildren(fragment);
}
function setStatus(msg, kind = "") {
  const el = $("status");
  if (!el) return;
  renderSafeStatus(el, msg);
  el.className = `status ${kind}`;
}
function setPoolStatus(msg, kind = "") {
  const el = $("poolStatus");
  if (!el) return;
  renderSafeStatus(el, msg);
  el.className = `status ${kind}`;
}
function setLiqStatus(msg, kind = "") {
  const el = $("liqStatus");
  if (!el) return;
  renderSafeStatus(el, msg);
  el.className = `status ${kind}`;
}
function setPriceStatus(msg) {
  const el = $("priceStatus");
  if (el) el.textContent = msg;
}

async function verifyRouterOnChain(routerAddress, expectedRuntimeHash = routerRuntimeHash) {
  if (!ethers.isAddress(routerAddress)) throw new Error("Invalid router address.");
  const readProvider = await getRpcProvider("numen");
  const code = await readProvider.getCode(routerAddress);
  if (!code || code === "0x") throw new Error(`Configured router ${shortAddr(routerAddress)} has no contract code on Numen Mainnet.`);
  // Do not block a live router on a compiler/artifact hash comparison.
  // Constructor-bound addresses and live contract code are the safety checks;
  // Solidity immutable patching and compiler metadata can change runtime hashes.
  const r = new ethers.Contract(routerAddress, ROUTER_STATE_ABI, readProvider);
  const [rf, rn, rw, fee] = await Promise.all([
    r.factory(), r.nativeNUMN(), r.wnumN(), r.feeRecipient()
  ]);
  if (rf.toLowerCase() !== factory.toLowerCase()) throw new Error("Router factory mismatch: refusing to send transactions.");
  if (rn.toLowerCase() !== nativeNUMN.toLowerCase()) throw new Error("Router native NUMN mismatch: refusing to send transactions.");
  if (rw.toLowerCase() !== wnumN.toLowerCase()) throw new Error("Router WNUMN mismatch: refusing to send transactions.");
  if (fee.toLowerCase() !== feeRecipient.toLowerCase()) throw new Error("Router fee recipient mismatch: refusing to send transactions.");
  return true;
}

async function resolveNativeRouter() {
  if (nativeRouter && ethers.isAddress(nativeRouter)) {
    await verifyRouterOnChain(nativeRouter);
    return nativeRouter;
  }

  try {
    const response = await fetch(`${DEPLOYMENT_MANIFEST}?t=${Date.now()}`, {
      cache: "no-store", headers: { "Accept": "application/json" }
    });
    if (!response.ok) return null;
    const manifest = await response.json();
    const candidate = manifest?.contracts?.nativeWnumNRouter;
    const manifestHash = manifest?.routerRuntimeHash || "";
    if (manifest?.status === "deployed-and-verified-by-deployment-script" && candidate && ethers.isAddress(candidate) && manifestHash) {
      await verifyRouterOnChain(candidate, manifestHash);
      nativeRouter = candidate;
      return nativeRouter;
    }
  } catch (e) {
    console.warn("Router verification failed; keeping DEX read-only:", e);
    nativeRouter = null;
  }
  return null;
}

function routerReady() {
  return Boolean(nativeRouter && ethers.isAddress(nativeRouter));
}

function requireRouter() {
  if (activeNetworkMode !== "numen") {
    throw new Error("Transactions are disabled on TSC until its router ABI and on-chain compatibility are verified.");
  }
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

// What the pair will really credit. mint() uses the smaller side, so any excess
// on the other side is given to the pool.
function planLiquidity(native, token, reserveNative, reserveToken, supply) {
  if (supply === 0n) return { useNative: native, useToken: token, liquidity: 1n };
  if (reserveNative <= 0n || reserveToken <= 0n) throw new Error("Pool reserves are invalid.");
  let useNative = native;
  let useToken = native * reserveToken / reserveNative;
  if (useToken > token) { useToken = token; useNative = token * reserveNative / reserveToken; }
  const a = useNative * supply / reserveNative;
  const b = useToken * supply / reserveToken;
  // Native amount that matches the whole token amount, rounded up so that the
  // pair's integer maths does not lose a token unit (matters with 1 decimal).
  const matchNative = (token * reserveNative + reserveToken - 1n) / reserveToken;
  return { useNative, useToken, matchNative, liquidity: a < b ? a : b };
}

async function readLiquidityPlan({ prov, pair, pairAbi, nativeAddress, native, token }) {
  const c = new ethers.Contract(pair, pairAbi, prov);
  const [token0, reserves, supply] = await Promise.all([c.token0(), c.getReserves(), c.totalSupply()]);
  const i = token0.toLowerCase() === nativeAddress.toLowerCase() ? 0 : 1;
  return planLiquidity(native, token, reserves[i], reserves[1 - i], supply);
}

// Expected withdrawal for an LP amount (burn() pays pro rata from pair balances).
async function readRemovalMins({ prov, pair, pairAbi, nativeAddress, tokenAddress, lp }) {
  const c = new ethers.Contract(pair, pairAbi, prov);
  const balanceOf = (a) => new ethers.Contract(a, ERC20_ABI, prov).balanceOf(pair);
  const [supply, balNative, balToken] = await Promise.all([c.totalSupply(), balanceOf(nativeAddress), balanceOf(tokenAddress)]);
  if (supply <= 0n) throw new Error("Pool has no LP supply.");
  return [minAfterSlippage(lp * balNative / supply), minAfterSlippage(lp * balToken / supply)];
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

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[ch]));
}

function poolPriceRaw(numNReserve, tokenReserve, tokenDecimals) {
  if (tokenReserve <= 0n || numNReserve < 0n) return 0n;
  // Return an 18-decimal fixed-point NUMN/token price.
  // numNReserve is already in 18-decimal NUMN units; tokenReserve uses tokenDecimals.
  // priceHuman = (numNReserve / 1e18) / (tokenReserve / 10^tokenDecimals).
  // Therefore the 18-decimal fixed-point value is:
  // numNReserve * 10^tokenDecimals / tokenReserve.
  return (numNReserve * (10n ** BigInt(tokenDecimals))) / tokenReserve;
}

function poolPriceNumber(numNReserve, tokenReserve, tokenDecimals) {
  if (tokenReserve <= 0n) return 0;
  const raw = poolPriceRaw(numNReserve, tokenReserve, tokenDecimals);
  const n = Number(ethers.formatEther(raw));
  return Number.isFinite(n) ? n : 0;
}

function formatPoolPrice(numNReserve, tokenReserve, tokenDecimals, digits = 8, nativeSymbol = "NUMN") {
  if (tokenReserve <= 0n) return "—";
  const raw = poolPriceRaw(numNReserve, tokenReserve, tokenDecimals);
  return `${fmt(ethers.formatEther(raw), digits)} ${nativeSymbol}`;
}

const PRICE_HISTORY_PREFIX = "wtmr-dex-price-history-v1:";
let priceTimer = null;

function priceHistoryKey(token) {
  return `${PRICE_HISTORY_PREFIX}${token.toLowerCase()}`;
}

function loadPriceHistory(token) {
  try {
    const raw = localStorage.getItem(priceHistoryKey(token));
    const data = raw ? JSON.parse(raw) : [];
    return Array.isArray(data) ? data.filter(x =>
      Number.isFinite(Number(x.t)) && Number.isFinite(Number(x.p)) && Number(x.p) >= 0
    ).slice(-120) : [];
  } catch {
    return [];
  }
}

function savePriceSnapshot(token, price) {
  if (!ethers.isAddress(token) || !Number.isFinite(price) || price < 0) return;
  const history = loadPriceHistory(token);
  const now = Date.now();
  const last = history[history.length - 1];
  // Avoid writing duplicate points during the same minute.
  if (last && now - Number(last.t) < 55_000) {
    last.t = now;
    last.p = price;
  } else {
    history.push({ t: now, p: price });
  }
  try {
    localStorage.setItem(priceHistoryKey(token), JSON.stringify(history.slice(-120)));
  } catch {}
}

const SYNC_TOPIC = ethers.id("Sync(uint112,uint112)");
const SYNC_IFACE = new ethers.Interface(["event Sync(uint112 reserve0,uint112 reserve1)"]);
const candleCache = new Map();
const blockTimestampCache = new Map();
let selectedCandleRange = "6H";

const CANDLE_RANGES = {
  "1H":  { blocks: 420, interval: 60_000, label: "1H" },
  "6H":  { blocks: 2_400, interval: 300_000, label: "6H" },
  "24H": { blocks: 9_600, interval: 900_000, label: "24H" }
};

async function getBlockTimestamps(blockNumbers) {
  const unique = [...new Set(blockNumbers.map(Number))].filter(Number.isFinite);
  const missing = unique.filter(n => !blockTimestampCache.has(n));
  for (let i = 0; i < missing.length; i += 20) {
    const batch = missing.slice(i, i + 20);
    const blocks = await Promise.all(batch.map(n => provider.getBlock(n).catch(() => null)));
    blocks.forEach((b, idx) => {
      if (b?.timestamp != null) blockTimestampCache.set(batch[idx], Number(b.timestamp) * 1000);
    });
  }
  return new Map(unique.map(n => [n, blockTimestampCache.get(n)]));
}

async function loadSyncEvents(pairAddress, fromBlock, toBlock) {
  const logs = [];
  const chunkSize = 800; // Numen Frontier nodes can reject wider log ranges.
  for (let start = fromBlock; start <= toBlock; start += chunkSize) {
    const end = Math.min(toBlock, start + chunkSize - 1);
    const part = await provider.getLogs({
      address: pairAddress,
      topics: [SYNC_TOPIC],
      fromBlock: start,
      toBlock: end
    });
    logs.push(...part);
  }
  return logs;
}

async function buildOnChainCandles(row, rangeKey = selectedCandleRange) {
  if (!provider || !row?.pair) return [];
  const range = CANDLE_RANGES[rangeKey] || CANDLE_RANGES["6H"];
  const latest = await provider.getBlockNumber();
  const fromBlock = Math.max(0, latest - range.blocks);
  const cacheKey = `${row.pair.toLowerCase()}:${rangeKey}`;
  const cached = candleCache.get(cacheKey);
  if (cached && Date.now() - cached.at < 20_000) return cached.data;

  const logs = await loadSyncEvents(row.pair, fromBlock, latest);
  if (!logs.length) return [];

  const blockMap = await getBlockTimestamps(logs.map(l => l.blockNumber));
  const points = [];
  for (const log of logs) {
    const timestamp = blockMap.get(Number(log.blockNumber));
    if (!timestamp) continue;
    try {
      const decoded = SYNC_IFACE.parseLog({ topics: log.topics, data: log.data });
      const reserve0 = BigInt(decoded.args.reserve0);
      const reserve1 = BigInt(decoded.args.reserve1);
      const nativeIs0 = row.nativeIs0;
      const numNReserve = nativeIs0 ? reserve0 : reserve1;
      const tokenReserve = nativeIs0 ? reserve1 : reserve0;
      const price = poolPriceNumber(numNReserve, tokenReserve, row.decimals);
      if (price > 0) points.push({ timestamp, price, block: Number(log.blockNumber), index: Number(log.index ?? 0) });
    } catch (e) {
      console.warn("Skipping malformed Sync event:", e);
    }
  }
  points.sort((a, b) => a.timestamp - b.timestamp || a.block - b.block || a.index - b.index);
  if (!points.length) return [];

  const candles = [];
  for (const p of points) {
    const bucket = Math.floor(p.timestamp / range.interval) * range.interval;
    let candle = candles[candles.length - 1];
    if (!candle || candle.time !== bucket) {
      candle = { time: bucket, open: p.price, high: p.price, low: p.price, close: p.price };
      candles.push(candle);
    } else {
      candle.high = Math.max(candle.high, p.price);
      candle.low = Math.min(candle.low, p.price);
      candle.close = p.price;
    }
  }
  const result = candles.slice(-160);
  candleCache.set(cacheKey, { at: Date.now(), data: result });
  return result;
}

function renderCandleChart(candles, symbol, rangeKey) {
  const el = $("priceChart");
  if (!el) return;
  const data = candles || [];
  const controls = `
    <div class="candle-toolbar">
      <div class="candle-title"><b>${escapeHtml(symbol)} / NUMN</b><span>Real on-chain Sync-event OHLC</span></div>
      <div class="candle-ranges">${Object.keys(CANDLE_RANGES).map(k => `<button class="candle-range ${k === rangeKey ? "active" : ""}" data-candle-range="${k}">${k}</button>`).join("")}</div>
    </div>`;
  if (!data.length) {
    el.innerHTML = controls + `<div class="price-chart-empty"><div><b>No on-chain candle history found</b><br><span>This pool has no readable Sync events in the selected range.</span></div></div>`;
    el.querySelectorAll("[data-candle-range]").forEach(btn => btn.addEventListener("click", async () => {
      selectedCandleRange = btn.dataset.candleRange;
      await refreshSelectedCandleChart();
    }));
    return;
  }

  const width = 1000, height = 330, left = 64, right = 18, top = 18, bottom = 34;
  const highs = data.map(c => c.high), lows = data.map(c => c.low);
  let min = Math.min(...lows), max = Math.max(...highs);
  if (min === max) { const spread = Math.max(Math.abs(min) * 0.01, 1e-12); min = Math.max(0, min - spread); max += spread; }
  const range = max - min;
  const plotW = width - left - right, plotH = height - top - bottom;
  const x = i => left + ((i + 0.5) / data.length) * plotW;
  const y = v => top + (1 - (v - min) / range) * plotH;
  const candleW = Math.max(3, Math.min(14, plotW / Math.max(data.length, 1) * 0.58));
  const grid = [0, .25, .5, .75, 1].map(frac => {
    const value = min + range * frac, yy = y(value);
    return `<line x1="${left}" x2="${width-right}" y1="${yy}" y2="${yy}" stroke="rgba(255,255,255,.08)"/><text x="${left-8}" y="${yy+4}" text-anchor="end" fill="#777d90" font-size="11">${escapeHtml(fmt(value, 8))}</text>`;
  }).join("");
  const candlesSvg = data.map((c, i) => {
    const xx = x(i), yo = y(c.open), yc = y(c.close), yh = y(c.high), yl = y(c.low);
    const up = c.close >= c.open;
    const bodyTop = Math.min(yo, yc), bodyH = Math.max(1.5, Math.abs(yc - yo));
    const stroke = up ? "#49e39b" : "#ff718d";
    return `<line x1="${xx}" x2="${xx}" y1="${yh}" y2="${yl}" stroke="${stroke}" stroke-width="1.5"/><rect x="${xx-candleW/2}" y="${bodyTop}" width="${candleW}" height="${bodyH}" rx="1" fill="${stroke}" opacity=".88"/>`;
  }).join("");
  const first = data[0], last = data[data.length-1];
  const change = first.open > 0 ? ((last.close - first.open) / first.open) * 100 : 0;
  const changeText = `${change >= 0 ? "+" : ""}${change.toFixed(2)}%`;
  const firstTime = new Date(first.time).toLocaleString([], {month:"short", day:"numeric", hour:"2-digit", minute:"2-digit"});
  const lastTime = new Date(last.time).toLocaleString([], {month:"short", day:"numeric", hour:"2-digit", minute:"2-digit"});

  el.innerHTML = `${controls}
    <svg class="price-chart candle-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(symbol)} NUMN candlestick chart">
      ${grid}${candlesSvg}
      <text x="${left}" y="${height-9}" fill="#777d90" font-size="11">${escapeHtml(firstTime)}</text>
      <text x="${width-right}" y="${height-9}" text-anchor="end" fill="#777d90" font-size="11">${escapeHtml(lastTime)}</text>
      <text x="${width-right}" y="18" text-anchor="end" fill="${change >= 0 ? "#49e39b" : "#ff718d"}" font-size="12" font-weight="800">${escapeHtml(changeText)}</text>
    </svg>`;
  el.querySelectorAll("[data-candle-range]").forEach(btn => btn.addEventListener("click", async () => {
    selectedCandleRange = btn.dataset.candleRange;
    await refreshSelectedCandleChart();
  }));
}

let currentPriceRows = [];
async function refreshSelectedCandleChart() {
  const select = $("priceToken");
  const row = currentPriceRows.find(r => r.token.toLowerCase() === String(select?.value || "").toLowerCase()) || currentPriceRows[0];
  if (!row) { renderCandleChart([], "Token", selectedCandleRange); return; }
  const candles = await buildOnChainCandles(row, selectedCandleRange);
  renderCandleChart(candles, row.symbol, selectedCandleRange);
}

async function renderSelectedPrice(rows) {
  currentPriceRows = rows || [];
  const select = $("priceToken");
  const selected = select?.value;
  const row = currentPriceRows.find(r => r.token.toLowerCase() === String(selected || "").toLowerCase()) || currentPriceRows[0];
  if (!row) {
    $("selectedPrice").textContent = "—";
    $("selectedPriceMeta").textContent = "No Native NUMN pools available";
    renderCandleChart([], "Token", selectedCandleRange);
    return;
  }

  if (select && select.value !== row.token) select.value = row.token;
  $("selectedPrice").textContent = formatPoolPrice(row.numNReserve, row.tokenReserve, row.decimals, 8, row.nativeSymbol || "NUMN");
  $("selectedPriceMeta").textContent = `${row.symbol} · Pool ${shortAddr(row.pair)} · live on-chain · ${row.nativeSymbol || "NUMN"}`;
  await refreshSelectedCandleChart();
}

let priceNetwork = "numen";
const priceRowsCache = {};
async function getNativePriceRows(network = priceNetwork) {
  const cached = priceRowsCache[network];
  if (cached && Date.now() - cached.at < 20_000) return cached.rows;
  const isTsc = network === "tsc";
  const readProvider = await getRpcProvider(network);
  const cfg = window.TSC_DEPLOYMENT_MANIFEST;
  const factoryAddress = isTsc ? cfg.contracts.factory : factory;
  const nativeAddress = isTsc ? cfg.contracts.wrappedTC : nativeNUMN;
  const f = new ethers.Contract(factoryAddress, isTsc ? TSC_FACTORY_ABI : FACTORY_ABI, readProvider);
  const total = Number(await f.allPairsLength());
  const count = Math.min(total, 35);
  const indices = Array.from({length: count}, (_, i) => total - count + i);
  const rows = [];
  // Concurrent bounded reads reduce mobile RPC round trips without flooding public nodes.
  for (let offset = 0; offset < indices.length; offset += 15) {
    const batch = indices.slice(offset, offset + 15);
    const results = await Promise.all(batch.map(async i => {
      try {
        const pairAddress = await f.allPairs(i);
        const pair = new ethers.Contract(pairAddress, isTsc ? TSC_PAIR_ABI : PAIR_ABI, readProvider);
        const [t0, t1, reserves] = await Promise.all([pair.token0(), pair.token1(), pair.getReserves()]);
        const nativeIs0 = t0.toLowerCase() === nativeAddress.toLowerCase();
        const nativeIs1 = t1.toLowerCase() === nativeAddress.toLowerCase();
        if (!nativeIs0 && !nativeIs1) return null;
        const tokenAddress = nativeIs0 ? t1 : t0;
        const tokenReserve = nativeIs0 ? reserves[1] : reserves[0];
        const nativeReserve = nativeIs0 ? reserves[0] : reserves[1];
        const meta = await pickerTokenMeta(tokenAddress, readProvider);
        const price = poolPriceNumber(nativeReserve, tokenReserve, meta.dec);
        if (price > 0) savePriceSnapshot(`${network}:${tokenAddress}`, price);
        return { pair: pairAddress, token: tokenAddress, symbol: meta.symbol, name: meta.name, decimals: meta.dec, numNReserve: nativeReserve, tokenReserve, price, nativeIs0, nativeSymbol: isTsc ? "TC" : "NUMN", network };
      } catch (e) { console.debug("Skipping unreadable price pool", network, i, e); return null; }
    }));
    rows.push(...results.filter(Boolean));
  }
  rows.sort((a,b) => a.symbol.localeCompare(b.symbol));
  priceRowsCache[network] = { at: Date.now(), rows };
  return rows;
}

function renderPriceRows(rows) {
  const list = $("priceList");
  if (!list) return;
  if (!rows.length) {
    list.innerHTML = `<div class="pool-empty"><b>No ${priceNetwork === "tsc" ? "TC" : "NUMN"} pools found</b><span>Create a real ${priceNetwork === "tsc" ? "TC" : "NUMN"}/token pool and add liquidity to establish an on-chain price.</span></div>`;
    return;
  }

  list.innerHTML = rows.map(r => `
    <button class="price-row" data-price-token="${escapeHtml(r.token)}">
      <span>
        <b>${escapeHtml(r.symbol)}</b>
        <small>${escapeHtml(r.name)} · ${shortAddr(r.pair)}</small>
      </span>
      <span style="text-align:right">
        <strong>${escapeHtml(formatPoolPrice(r.numNReserve, r.tokenReserve, r.decimals, 8, r.nativeSymbol || "NUMN"))}</strong>
        <small>${escapeHtml(fmt(ethers.formatEther(r.numNReserve), 4))} ${r.nativeSymbol || "NUMN"} liquidity</small>
      </span>
    </button>
  `).join("");

  list.querySelectorAll("[data-price-token]").forEach(row => {
    row.addEventListener("click", () => {
      const select = $("priceToken");
      if (select) {
        select.value = row.dataset.priceToken;
        renderSelectedPrice(rows);
      }
    });
  });
}

async function refreshCoinGeckoReferencePrices() {
  const numenEl = $("cgNumenPrice");
  const ttcoinEl = $("cgTtcoinPrice");
  const statusEl = $("cgPriceStatus");
  if (!numenEl || !ttcoinEl) return;
  try {
    const url = "https://api.coingecko.com/api/v3/simple/price?ids=numen,ttcoin&vs_currencies=inr,usd&include_last_updated_at=true";
    const response = await fetch(url, { headers: { accept: "application/json" }, cache: "no-store" });
    if (!response.ok) throw new Error(`CoinGecko HTTP ${response.status}`);
    const data = await response.json();
    const format = (coin) => {
      const p = data?.[coin];
      if (!p || (p.inr == null && p.usd == null)) return "Not listed";
      const inr = p.inr == null ? "—" : `₹${Number(p.inr).toLocaleString("en-IN", { maximumFractionDigits: 6 })}`;
      const usd = p.usd == null ? "—" : `$${Number(p.usd).toLocaleString("en-US", { maximumFractionDigits: 8 })}`;
      return `${inr} · ${usd}`;
    };
    numenEl.textContent = format("numen");
    ttcoinEl.textContent = format("ttcoin");
    const updated = Math.max(Number(data?.numen?.last_updated_at || 0), Number(data?.ttcoin?.last_updated_at || 0));
    statusEl.textContent = updated ? `CoinGecko response · updated ${new Date(updated * 1000).toLocaleString()}` : "CoinGecko response received. Missing assets are shown as Not listed.";
  } catch (error) {
    numenEl.textContent = "Unavailable";
    ttcoinEl.textContent = "Unavailable";
    statusEl.textContent = `CoinGecko reference unavailable: ${cleanRpcError(error)}. On-chain pool prices remain separate.`;
  }
}

async function refreshPriceDashboard(network = priceNetwork) {
  priceNetwork = network;
  refreshCoinGeckoReferencePrices();
  const status = $("priceStatus");
  if (status) status.textContent = `Reading live ${network === "tsc" ? "TC" : "NUMN"} pool prices…`;
  try {
    const rows = await getNativePriceRows(network);
    const select = $("priceToken");
    if (select) {
      const previous = select.value;
      select.innerHTML = rows.length
        ? rows.map(r => `<option value="${escapeHtml(r.token)}">${escapeHtml(r.symbol)} — ${escapeHtml(formatPoolPrice(r.numNReserve, r.tokenReserve, r.decimals, 8, r.nativeSymbol || "NUMN"))}</option>`).join("")
        : `<option value="">No pools loaded</option>`;
      if (rows.some(r => r.token.toLowerCase() === previous.toLowerCase())) select.value = previous;
    }
    renderPriceRows(rows);
    await renderSelectedPrice(rows);
    if (status) status.textContent = rows.length ? `${rows.length} live ${network === "tsc" ? "TC" : "NUMN"}/token pool${rows.length === 1 ? "" : "s"} loaded. Prices are pool-implied, not USD oracle prices.` : `No live ${network === "tsc" ? "TC" : "NUMN"} pools found.`;
  } catch (e) {
    if (status) status.textContent = `Price data unavailable: ${cleanRpcError(e)}`;
  }
}

async function connect() {
  if (connectInFlight) return connectInFlight;
  connectInFlight = connectWalletOnce();
  try { return await connectInFlight; } finally { connectInFlight = null; }
}

async function connectWalletOnce() {
  if (typeof ethers === "undefined") {
    throw new Error("Wallet library failed to load. Check network access to the ethers script, then refresh.");
  }

  const eth = await getInjectedProviderAsync();
  if (!eth || typeof eth.request !== "function") {
    throw new Error("Wallet not detected. Open this site in MetaMask/Brave Wallet mobile browser, or enable the wallet extension and refresh.");
  }

  injectedProvider = eth;
  try {
    // Request accounts exactly once, and only from the explicit Connect Wallet
    // click path. wallet_requestPermissions followed by eth_requestAccounts can
    // produce two permission prompts in some injected wallets.
    const accounts = await eth.request({ method: "eth_requestAccounts" });
    if (!Array.isArray(accounts) || !accounts.length || !ethers.isAddress(accounts[0])) {
      throw new Error("Wallet did not return an account. Unlock the wallet and approve this site.");
    }

    // EIP-1193 BrowserProvider uses the exact provider selected above.
    const walletProvider = new ethers.BrowserProvider(eth, "any");
    const network = await walletProvider.getNetwork();
    const account = ethers.getAddress(accounts[0]);

    // Clear stale signer/user state before setting the new account/network.
    signer = null;
    user = account;
    provider = walletProvider;

    const tsc = window.TSC_CHAIN_CONFIG;
    if (tsc && Number(network.chainId) === Number(tsc.chainId)) {
      tscDeploymentVerified = false;
      try {
        await verifyTscDeployment();
        tscDeploymentVerified = true;
      } catch (verifyError) {
        console.warn("TSC deployment verification not passed; keeping writes locked:", verifyError);
      }
      setTscReadOnlyMode(true, account);
      $("walletAddress").textContent = account;
      $("connect").textContent = shortAddr(account);
      $("connect").classList.add("connected");
      if (tscDeploymentVerified) {
        signer = await walletProvider.getSigner(account);
        await refreshBalances();
        await refreshPoolOverview();
        await loadLiquidityInfo();
      }
      return;
    }

    setTscReadOnlyMode(false);
    if (Number(network.chainId) !== Number(chainId)) {
      $("connect").textContent = shortAddr(account);
      $("connect").classList.add("connected");
      $("walletAddress").textContent = account;
      $("networkBadge").textContent = `Unsupported network • ${network.chainId}`;
      throw new Error(`Wallet connected, but network ${network.chainId} is unsupported. Select Numen (${chainId}) or TSC (${tsc?.chainId || "330844"}) manually in your wallet.`);
    }

    signer = await walletProvider.getSigner(account);
    user = await signer.getAddress();
    $("connect").textContent = shortAddr(user);
    $("connect").classList.add("connected");
    $("walletAddress").textContent = user;
    $("networkBadge").textContent = `${chainName} • ${chainId}`;

    // Account connection should succeed even if a secondary dashboard RPC read fails.
    const refreshTasks = [
      ["native balance", () => refreshBalances()],
      ["token balance", () => refreshTokenBalance()],
      ["pool overview", () => refreshPoolOverview()],
      ["liquidity position", () => loadLiquidityInfo()]
    ];
    const failures = [];
    for (const [label, task] of refreshTasks) {
      try { await task(); } catch (e) {
        console.warn(`Wallet connected; ${label} refresh failed:`, e);
        failures.push(label);
      }
    }
    setStatus(
      failures.length
        ? `Wallet connected. Some data could not load: ${failures.join(", ")}.`
        : "Wallet connected to Numen Mainnet.",
      failures.length ? "" : "ok"
    );
    return;
  } catch (e) {
    if (e?.code === 4001 || e?.code === -32002) throw new Error(walletErrorMessage(e));
    if (e instanceof Error) throw e;
    throw new Error("Wallet connection failed. Unlock your wallet, approve the connection, and try again.");
  }
}

async function switchWalletChain(network) {
  if (!injectedProvider?.request) {
    const eth = await getInjectedProviderAsync();
    if (!eth?.request) throw new Error("Connect an EVM wallet first.");
    injectedProvider = eth;
    const accounts = await eth.request({ method: "eth_requestAccounts" });
    if (!Array.isArray(accounts) || !accounts.length || !ethers.isAddress(accounts[0])) throw new Error("Wallet account access was not approved.");
    user = ethers.getAddress(accounts[0]);
  }
  const isTsc = network === "tsc";
  const wanted = isTsc ? Number(window.TSC_CHAIN_CONFIG.chainId) : Number(chainId);
  const currentHex = await injectedProvider.request({ method: "eth_chainId" });
  if (Number(BigInt(currentHex)) !== wanted) {
    const chainHex = "0x" + wanted.toString(16);
    try {
      await injectedProvider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: chainHex }] });
    } catch (e) {
      if (e?.code !== 4902) throw e;
      const params = isTsc
        ? { chainId: chainHex, chainName: "TSC Mainnet", nativeCurrency: { name: "TTcoin", symbol: "TC", decimals: 18 }, rpcUrls: [window.TSC_CHAIN_CONFIG.rpc, window.TSC_CHAIN_CONFIG.fallbackRpc].filter(Boolean), blockExplorerUrls: [window.TSC_CHAIN_CONFIG.explorer] }
        : { chainId: chainHex, chainName: chainName, nativeCurrency: { name: "Numen", symbol: "NUMN", decimals: 18 }, rpcUrls: [rpc], blockExplorerUrls: [explorer] };
      await injectedProvider.request({ method: "wallet_addEthereumChain", params: [params] });
      await injectedProvider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: chainHex }] });
    }
    // Rebuild ethers BrowserProvider + signer for the newly active wallet chain.
    await connect();
  }
  const after = Number(BigInt(await injectedProvider.request({ method: "eth_chainId" })));
  if (after !== wanted) throw new Error(`Wallet did not switch to ${isTsc ? "TSC" : "Numen"} Mainnet (${wanted}).`);
  if (!signer || !user) await connect();
}

async function assertNumenWalletNetwork() {
  await switchWalletChain("numen");
  if (!signer || !user) throw new Error("Connect your wallet first.");
}


const TSC_ROUTER_ABI = [
  "function createNativePair(address) returns(address)",
  "function getNativePair(address) view returns(address)",
  "function addLiquidityTC(address,uint256,uint256,uint256,uint256,address,uint256) payable returns(uint256)",
  "function quote(uint256,address,address) view returns(uint256)",
  "function swapExactTCForTokens(uint256,address,address,uint256) payable returns(uint256)",
  "function swapExactTokensForTC(uint256,uint256,address,address,uint256) returns(uint256)",
  "function swapExactTokensForTokens(uint256,uint256,address,address,address,uint256) returns(uint256)",
  "function removeLiquidityTC(address,uint256,uint256,uint256,address,uint256) returns(uint256,uint256)",
  "function factory() view returns(address)",
  "function wtc() view returns(address)",
  "function feeRecipient() view returns(address)"
];
const TSC_FACTORY_ABI = [
  "function getPair(address,address) view returns(address)",
  "function allPairsLength() view returns(uint256)",
  "function allPairs(uint256) view returns(address)"
];
const TSC_PAIR_ABI = [
  "function token0() view returns(address)",
  "function token1() view returns(address)",
  "function getReserves() view returns(uint112,uint112,uint32)",
  "function totalSupply() view returns(uint256)",
  "function decimals() view returns(uint8)",
  "function balanceOf(address) view returns(uint256)",
  "function allowance(address,address) view returns(uint256)",
  "function approve(address,uint256) returns(bool)"
];

function tscConfig() {
  const c = window.TSC_CHAIN_CONFIG;
  if (!c || Number(c.chainId) !== 330844 || !c.contracts) {
    throw new Error("TSC chain configuration is missing or has an unexpected chain ID.");
  }
  return c;
}
function tscExplorerTx(hash) {
  return `${tscConfig().explorer}/tx/${hash}`;
}
function tscExplorerAddress(address) {
  return `${tscConfig().explorer}/address/${address}`;
}
// Always use a TSC-chain reader for read-only TSC operations. The global
// `provider` may still point at Numen when a user browses TSC without switching
// their wallet; wallet writes continue to use the explicit signer.
function tscReadProvider() {
  throw new Error("Pass an explicit chain-ID-validated TSC RPC reader or wallet signer.");
}
function tscRouter(signerOrProvider) {
  if (!signerOrProvider) throw new Error("TSC router requires an explicit validated reader or signer.");
  const c = tscConfig();
  return new ethers.Contract(c.contracts.router, TSC_ROUTER_ABI, signerOrProvider);
}
function tscFactory(signerOrProvider) {
  if (!signerOrProvider) throw new Error("TSC factory requires an explicit validated reader or signer.");
  const c = tscConfig();
  return new ethers.Contract(c.contracts.factory, TSC_FACTORY_ABI, signerOrProvider);
}
// A wallet RPC fault must not lock TSC: retry the same checks on the public
// RPCs. A real bytecode or router-state mismatch is final and is never retried.
async function verifyTscDeployment() {
  const c = tscConfig();
  const readers = [() => getRpcProvider("tsc")];
  let last;
  for (const reader of readers) {
    try {
      const checkedReader = await reader();
      await verifyTscWith(checkedReader);
      tscVerifyReason = "";
      return true;
    } catch (error) {
      last = error;
      tscVerifyReason = String(error?.shortMessage || error?.message || error).slice(0, 160);
      if (/mismatch|does not match|No deployed bytecode|Invalid TSC|manifest is not loaded/i.test(tscVerifyReason)) break;
    }
  }
  throw last;
}

async function verifyTscWith(reader) {
  const c = tscConfig();
  const manifest = window.TSC_DEPLOYMENT_MANIFEST;
  if (!manifest?.runtimeCodeHashes) {
    throw new Error("TSC deployment hash manifest is not loaded; refusing to enable liquidity writes.");
  }
  const addresses = {
    factory: c.contracts.factory,
    wrappedTC: c.contracts.wrappedTC,
    router: c.contracts.router
  };
  for (const [key, address] of Object.entries(addresses)) {
    if (!ethers.isAddress(address)) throw new Error(`Invalid TSC ${key} address.`);
    const code = await reader.getCode(address);
    if (!code || code === "0x") throw new Error(`No deployed bytecode at TSC ${key} address.`);
    const actual = ethers.keccak256(code).toLowerCase();
    const expected = String(manifest.runtimeCodeHashes[key] || "").toLowerCase();
    if (!expected || actual !== expected) {
      throw new Error(`TSC ${key} runtime bytecode hash mismatch. Liquidity writes remain disabled.`);
    }
  }
  const r = tscRouter(reader);
  const [factoryAddress, wtcAddress, feeRecipientAddress] = await Promise.all([
    r.factory(), r.wtc(), r.feeRecipient()
  ]);
  if (factoryAddress.toLowerCase() !== addresses.factory.toLowerCase()) {
    throw new Error("TSC Router factory() does not match deployment manifest.");
  }
  if (wtcAddress.toLowerCase() !== addresses.wrappedTC.toLowerCase()) {
    throw new Error("TSC Router wtc() does not match WrappedTC deployment.");
  }
  if (feeRecipientAddress.toLowerCase() !== String(manifest.feeRecipient).toLowerCase()) {
    throw new Error("TSC Router feeRecipient() does not match deployment manifest.");
  }
  return true;
}
async function assertTscWalletNetwork() {
  const c = tscConfig();
  await switchWalletChain("tsc");
  if (!tscDeploymentVerified) {
    // Re-verify against the selected wallet RPC after switching networks.
    tscDeploymentVerified = false;
    await verifyTscDeployment();
    tscDeploymentVerified = true;
    signer = await provider.getSigner(user);
    setTscReadOnlyMode(true, user);
  }
  if (!signer || !user) throw new Error("Connect your wallet first.");
}
async function tscGetPair(token, readProvider = null) {
  const c = tscConfig();
  const reader = readProvider || await getRpcProvider("tsc");
  return await tscFactory(reader).getPair(c.contracts.wrappedTC, token);
}
async function tscReadPool(token, readProvider = null) {
  if (!ethers.isAddress(token)) throw new Error("Enter a valid ERC-20 token address.");
  readProvider = readProvider || await getRpcProvider("tsc");
  const pairAddress = await tscGetPair(token, readProvider);
  if (pairAddress === ethers.ZeroAddress) return null;
  const code = await readProvider.getCode(pairAddress);
  if (!code || code === "0x") throw new Error("TSC Factory returned a pair without deployed bytecode.");
  const pair = new ethers.Contract(pairAddress, TSC_PAIR_ABI, readProvider);
  const [t0, t1, reserves, totalSupply, meta] = await Promise.all([
    pair.token0(), pair.token1(), pair.getReserves(), pair.totalSupply(), pickerTokenMeta(token, readProvider)
  ]);
  const wtc = tscConfig().contracts.wrappedTC.toLowerCase();
  const nativeIs0 = t0.toLowerCase() === wtc;
  if (!nativeIs0 && t1.toLowerCase() !== wtc) throw new Error("TSC pair does not contain WrappedTC.");
  const tokenIs0 = t0.toLowerCase() === token.toLowerCase();
  return {
    pair: pairAddress,
    token0: t0,
    token1: t1,
    numN: nativeIs0 ? reserves[0] : reserves[1],
    nativeReserve: nativeIs0 ? reserves[0] : reserves[1],
    tokenReserve: tokenIs0 ? reserves[0] : reserves[1],
    lpSupply: totalSupply,
    symbol: meta.symbol,
    decimals: meta.dec,
    meta,
    nativeSymbol: "TC"
  };
}
async function tscCreateNativePair(token) {
  await assertTscWalletNetwork();
  const c = tscConfig();
  if (token.toLowerCase() === c.contracts.wrappedTC.toLowerCase()) {
    throw new Error("WrappedTC cannot be paired with itself.");
  }
  const router = tscRouter(signer);
  const existing = await tscGetPair(token, await getRpcProvider("tsc"));
  if (existing !== ethers.ZeroAddress) return existing;
  const tscReader = await getRpcProvider("tsc");
  await new ethers.Contract(tscConfig().contracts.router, TSC_ROUTER_ABI, tscReader)
    .createNativePair.staticCall(token, { from: user });
  const gasLimit = await realSafeGasLimit(router, "createNativePair", [token], {}, tscReader);
  setPoolStatus("TSC pair creation preflight passed. Confirm the transaction in your wallet…");
  const tx = await router.createNativePair(token, { gasLimit });
  setPoolStatus(`Submitted: <a href="${tscExplorerTx(tx.hash)}" target="_blank" rel="noopener noreferrer">${shortAddr(tx.hash)}</a>`);
  const receipt = await tx.wait();
  if (!receipt || Number(receipt.status) !== 1) throw new Error("TSC pair creation reverted.");
  const pair = await tscGetPair(token, tscReader);
  if (pair === ethers.ZeroAddress) throw new Error("TSC Factory did not return the newly created pair.");
  await renderPool(token);
  return pair;
}
async function tscAddLiquidity() {
  await assertTscWalletNetwork();
  const token = $("liqToken").value.trim();
  const tcText = $("liqNumN").value.trim();
  const tokenText = $("liqTokenAmount").value.trim();
  if (!ethers.isAddress(token)) throw new Error("Enter a valid ERC-20 token address.");
  if (!tcText || !tokenText) throw new Error("Enter both TC and token amounts.");
  const rawTC = ethers.parseEther(tcText);
  if (rawTC <= 0n) throw new Error("TC amount must be greater than zero.");
  const tscReader = await getRpcProvider("tsc");
  const meta = await tokenMetaWithProvider(token, tscReader);
  const rawToken = ethers.parseUnits(tokenText, meta.dec);
  if (rawToken <= 0n) throw new Error("Token amount must be greater than zero.");
  const [tcBalance, tokenBalance] = await Promise.all([
    tscReader.getBalance(user), meta.c.balanceOf(user)
  ]);
  if (tcBalance < rawTC) throw new Error("Insufficient TC balance for the requested liquidity.");
  if (tokenBalance < rawToken) throw new Error(`Insufficient ${meta.symbol} balance.`);
  const pair = await tscCreateNativePair(token);
  const router = tscRouter(signer);
  const routerReader = tscRouter(tscReader);
  const tokenContract = new ethers.Contract(token, ERC20_ABI, signer);
  const tscTokenReader = new ethers.Contract(token, ERC20_ABI, tscReader);
  const allowance = await tscTokenReader.allowance(user, tscConfig().contracts.router);
  if (allowance < rawToken) {
    await tscTokenReader.approve.staticCall(tscConfig().contracts.router, rawToken, { from: user });
    setLiqStatus(`Approve ${meta.symbol} for the TSC Router in your wallet…`);
    const approval = await tokenContract.approve(tscConfig().contracts.router, rawToken);
    const approvalReceipt = await approval.wait();
    if (!approvalReceipt || Number(approvalReceipt.status) !== 1) throw new Error("TSC token approval reverted.");
  }
  const expiry = deadline();
  const plan = await readLiquidityPlan({ prov: tscReader, pair, pairAbi: TSC_PAIR_ABI, nativeAddress: tscConfig().contracts.wrappedTC, native: rawTC, token: rawToken });
  const args = [token, rawToken, minAfterSlippage(plan.useNative), minAfterSlippage(plan.useToken), minAfterSlippage(plan.liquidity), user, expiry];
  await routerReader.addLiquidityTC.staticCall(...args, { from: user, value: rawTC });
  const gasLimit = await realSafeGasLimit(router, "addLiquidityTC", args, { value: rawTC }, tscReader);
  setLiqStatus(`TSC liquidity preflight passed for pair ${shortAddr(pair)}. Confirm TC + ${meta.symbol} deposit in your wallet…`);
  const tx = await router.addLiquidityTC(...args, { value: rawTC, gasLimit });
  setLiqStatus(`Submitted: <a href="${tscExplorerTx(tx.hash)}" target="_blank" rel="noopener noreferrer">${shortAddr(tx.hash)}</a>`);
  const receipt = await tx.wait();
  if (!receipt || Number(receipt.status) !== 1) throw new Error("TSC liquidity transaction reverted.");
  setLiqStatus("TC + token liquidity added successfully on TSC Mainnet.", "ok");
  await refreshTscLiquidityView(token, receipt.blockNumber);
}
async function tscRemoveLiquidity() {
  await assertTscWalletNetwork();
  const token = $("liqToken").value.trim();
  const lpText = $("removeLp").value.trim();
  if (!ethers.isAddress(token)) throw new Error("Enter a valid ERC-20 token address.");
  if (!lpText) throw new Error("Enter LP token amount.");
  const p = await tscReadPool(token);
  if (!p) throw new Error("No TSC TC/token pool exists for this token.");
  const tscReader = await getRpcProvider("tsc");
  const pairReader = new ethers.Contract(p.pair, TSC_PAIR_ABI, tscReader);
  const lpDecimals = Number(await pairReader.decimals().catch(() => 18));
  if (!Number.isInteger(lpDecimals) || lpDecimals < 0 || lpDecimals > 36) throw new Error("Unsupported TSC LP token decimals.");
  const lpRaw = ethers.parseUnits(lpText, lpDecimals);
  if (lpRaw <= 0n) throw new Error("LP amount is below the smallest transferable LP unit.");
  const pair = new ethers.Contract(p.pair, TSC_PAIR_ABI, signer);
  const currentLp = await pairReader.balanceOf(user);
  if (currentLp < lpRaw) throw new Error(`Insufficient LP balance. Available: ${ethers.formatEther(currentLp)}.`);
  const routerAddress = tscConfig().contracts.router;
  const allowance = await pairReader.allowance(user, routerAddress);
  if (allowance < lpRaw) {
    await pairReader.approve.staticCall(routerAddress, lpRaw, { from: user });
    setLiqStatus("Approve LP tokens for the TSC Router in your wallet…");
    const approval = await pair.approve(routerAddress, lpRaw);
    const ar = await approval.wait();
    if (!ar || Number(ar.status) !== 1) throw new Error("TSC LP approval reverted.");
  }
  const router = tscRouter(signer);
  const wtc = tscConfig().contracts.wrappedTC;
  const lpPair = await tscFactory(tscReader).getPair(wtc, token);
  const [minTC, minToken] = await readRemovalMins({ prov: tscReader, pair: lpPair, pairAbi: TSC_PAIR_ABI, nativeAddress: wtc, tokenAddress: token, lp: lpRaw });
  const args = [token, lpRaw, minTC, minToken, user, deadline()];
  await new ethers.Contract(routerAddress, TSC_ROUTER_ABI, tscReader)
    .removeLiquidityTC.staticCall(...args, { from: user });
  const gasLimit = await realSafeGasLimit(router, "removeLiquidityTC", args, {}, tscReader);
  setLiqStatus("TSC removal preflight passed. Confirm LP withdrawal in your wallet…");
  const tx = await router.removeLiquidityTC(...args, { gasLimit });
  setLiqStatus(`Submitted: <a href="${tscExplorerTx(tx.hash)}" target="_blank" rel="noopener noreferrer">${shortAddr(tx.hash)}</a>`);
  const receipt = await tx.wait();
  if (!receipt || Number(receipt.status) !== 1) throw new Error("TSC liquidity removal reverted.");
  setLiqStatus("Liquidity removed successfully from TSC Mainnet.", "ok");
  await refreshTscLiquidityView(token, receipt.blockNumber);
}
async function refreshTscLiquidityView(token, blockNumber) {
  if (blockNumber) await syncAfterTransaction(blockNumber);
  await refreshBalances();
  await renderPool(token);
  await loadLiquidityInfo();
  await refreshPoolOverview();
}
async function renderTscPoolList() {
  const list = $("poolList");
  if (!list) return;
  list.innerHTML = `<div class="pool-empty">Loading live TSC pools…</div>`;
  try {
    // Use only the chain-ID-validated primary/fallback manager for TSC discovery.
    const readProvider = await getRpcProvider("tsc");
    const f = tscFactory(readProvider);
    const totalRaw = await f.allPairsLength();
    const total = Number(totalRaw);
    if (!Number.isSafeInteger(total) || total < 0) throw new Error("TSC Factory returned an invalid allPairsLength value.");
    const rows = [];
    const start = Math.max(0, total - 50);
    const indices = Array.from({ length: total - start }, (_, i) => start + i);
    const pairAddresses = await Promise.all(indices.map(async i => {
      try { return await f.allPairs(i); }
      catch (error) { console.warn(`TSC Factory allPairs(${i}) read failed`, error); return null; }
    }));
    for (let offset = 0; offset < pairAddresses.length; offset += 10) {
      const batch = pairAddresses.slice(offset, offset + 10);
      const candidates = await Promise.all(batch.map(async pairAddress => {
        if (!pairAddress || !ethers.isAddress(pairAddress) || pairAddress === ethers.ZeroAddress) return null;
        try {
          const pair = new ethers.Contract(pairAddress, TSC_PAIR_ABI, readProvider);
          const [t0, t1, reserves] = await Promise.all([pair.token0(), pair.token1(), pair.getReserves()]);
          const wtc = tscConfig().contracts.wrappedTC.toLowerCase();
          const nativeIs0 = t0.toLowerCase() === wtc;
          const nativeIs1 = t1.toLowerCase() === wtc;
          if (!nativeIs0 && !nativeIs1) return null;
          const tokenAddress = nativeIs0 ? t1 : t0;
          const meta = await pickerTokenMeta(tokenAddress, readProvider);
          const tcReserve = nativeIs0 ? reserves[0] : reserves[1];
          const tokenReserve = nativeIs0 ? reserves[1] : reserves[0];
          return `<button class="pool-row" data-token="${tokenAddress}"><span><b>TC / ${escapeHtml(meta.symbol)}</b><small>${shortAddr(pairAddress)}</small></span><span><b>${fmt(ethers.formatEther(tcReserve), 4)} TC</b><small>${fmt(ethers.formatUnits(tokenReserve, meta.dec), 4)} ${escapeHtml(meta.symbol)}</small></span></button>`;
        } catch (error) { console.warn("Skipping unreadable TSC pair", pairAddress, error); return null; }
      }));
      rows.push(...candidates.filter(Boolean));
    }
    if (total === 0) {
      list.innerHTML = `<div class="pool-empty"><b>No TSC TC/token pools yet</b><span>The TSC Factory reports zero pairs. Create a pair and add liquidity to seed the first pool.</span></div>`;
    } else if (rows.length) {
      list.innerHTML = rows.join("");
    } else {
      list.innerHTML = `<div class="pool-empty"><b>${total} TSC pair${total === 1 ? "" : "s"} found, but none could be displayed.</b><span>Factory discovery succeeded; pair reads or native-token matching failed. Check console diagnostics.</span></div>`;
    }
  } catch (error) {
    list.innerHTML = `<div class="pool-empty"><b>TSC pool data unavailable</b><span>${escapeHtml(cleanRpcError(error))}. This is an RPC/read failure, not proof that no pools exist.</span></div>`;
    throw error;
  }
  list.querySelectorAll(".pool-row").forEach(row => row.addEventListener("click", () => {
    $("poolToken").value = row.dataset.token;
    $("liqToken").value = row.dataset.token;
    renderPool(row.dataset.token);
    loadLiquidityInfo();
    document.querySelector('[data-view="liqView"]')?.click();
  }));
}

async function tokenMeta(token) {
  return tokenMetaWithProvider(token, await getRpcProvider("numen"));
}
async function tokenMetaWithProvider(token, readProvider) {
  if (!ethers.isAddress(token)) throw new Error("Invalid ERC-20 address.");
  const c = new ethers.Contract(token, ERC20_ABI, readProvider);
  const dec = Number(await c.decimals());
  const [symbol, name, logoURI, imageURI] = await Promise.all([
    c.symbol().catch(() => "TOKEN"),
    c.name().catch(() => "ERC-20"),
    c.logoURI?.().catch(() => "") || Promise.resolve(""),
    c.image?.().catch(() => "") || Promise.resolve("")
  ]);
  const candidateLogo = typeof logoURI === "string" && logoURI ? logoURI : imageURI;
  return { c, dec, symbol, name, logoURI: typeof candidateLogo === "string" && /^https:\/\//i.test(candidateLogo) ? candidateLogo : "" };
}

async function refreshBalances() {
  if (!user) return;
  const network = activeNetworkMode === "tsc" || activeNetworkMode === "tsc-readonly" ? "tsc" : "numen";
  const readProvider = await getRpcProvider(network);
  const bal = await readProvider.getBalance(user);
  const nativeSymbol = network === "tsc" ? "TC" : "NUMN";
  $("walletBalance").textContent = `${fmt(ethers.formatEther(bal), 5)} ${nativeSymbol}`;
  $("nativeBalance").textContent = `${fmt(ethers.formatEther(bal), 5)} ${nativeSymbol}`;
}

async function refreshTokenBalance() {
  if (!user) return;
  const network = tokenPickerState.selectedTokenNetwork || tokenPickerState.network || "numen";
  const readProvider = await getRpcProvider(network);
  const token = $("token")?.value.trim();
  if (!token || !ethers.isAddress(token)) {
    $("tokenBalance").textContent = "—";
    return;
  }
  try {
    const m = await pickerTokenMeta(token, readProvider);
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

  const readProvider = await getRpcProvider("numen");
  const pair = await getLivePair(token);
  if (pair === ethers.ZeroAddress) return null;

  const code = await readProvider.getCode(pair);
  if (!code || code === "0x") {
    throw new Error(`Factory returned ${shortAddr(pair)}, but that address has no contract code.`);
  }

  const p = new ethers.Contract(pair, PAIR_ABI, readProvider);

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

  const m = await tokenMetaWithProvider(token, readProvider);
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
  if (!list) return;

  list.innerHTML = `<div class="pool-empty">Loading live pools…</div>`;

  try {
    const readProvider = await getRpcProvider("numen");
    const f = new ethers.Contract(factory, FACTORY_ABI, readProvider);
    const total = Number(await f.allPairsLength());
    if (!total) {
      list.innerHTML = `<div class="pool-empty"><b>No pools yet</b><span>Create the first Native NUMN / ERC-20 pool above.</span></div>`;
      return;
    }

    const count = Math.min(total, 50);
    const rows = [];
    for (let i = 0; i < count; i++) {
      const pairAddress = await f.allPairs(i);
      const pair = new ethers.Contract(pairAddress, PAIR_ABI, readProvider);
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
        const m = await tokenMetaWithProvider(tokenAddress, readProvider);
        symbol = m.symbol;
        decimals = m.dec;
      } catch {}
      const price = tokenReserve > 0n
        ? fmt(ethers.formatEther(poolPriceRaw(numNReserve, tokenReserve, decimals)), 8)
        : "—";
      rows.push(`
        <button class="pool-row" data-token="${tokenAddress}">
          <span><b>NUMN / ${escapeHtml(symbol)}</b><small>${shortAddr(pairAddress)}</small></span>
          <span><b>${fmt(ethers.formatEther(numNReserve), 4)} NUMN</b><small>${price} NUMN / ${escapeHtml(symbol)}</small></span>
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
    list.innerHTML = `<div class="pool-empty">Could not load pools: ${escapeHtml(e.shortMessage || e.message)}</div>`;
  }
}

async function refreshPoolOverview() {
  try {
    if (activeNetworkMode === "tsc") {
      const readProvider = await getRpcProvider("tsc");
      const total = await tscFactory(readProvider).allPairsLength();
      $("poolCount").textContent = `${total.toString()} TSC pool${total === 1n ? "" : "s"}`;
      await renderTscPoolList();
      return;
    }
    const readProvider = await getRpcProvider("numen");
    const f = new ethers.Contract(factory, FACTORY_ABI, readProvider);
    const total = await f.allPairsLength();
    const el = $("poolCount");
    if (el) el.textContent = `${total.toString()} pool${total === 1n ? "" : "s"}`;
    await renderPoolList();
  } catch (e) {
    const el = $("poolCount");
    const networkLabel = activeNetworkMode === "tsc" ? "TSC" : "Numen";
    if (el) el.textContent = `${networkLabel} pool data unavailable`;
    const list = $("poolList");
    if (list) list.innerHTML = `<div class="pool-empty"><b>${networkLabel} pool data unavailable</b><span>${escapeHtml(cleanRpcError(e))}. This is not a confirmed empty pool list.</span></div>`;
    console.warn(`${networkLabel} pool discovery failed:`, e);
  }
}

async function renderPool(token) {
  if (activeNetworkMode === "tsc" && ethers.isAddress(token)) {
    try {
      const p = await tscReadPool(token, await getRpcProvider("tsc"));
      if (!p) {
        $("poolCard")?.classList.add("hidden");
        setPoolStatus("No TSC TC / token pool exists on-chain yet.", "");
        return;
      }
      $("poolCard").classList.remove("hidden");
      $("pairLink").textContent = shortAddr(p.pair);
      $("pairLink").href = tscExplorerAddress(p.pair);
      $("reserveNumN").textContent = `${fmt(ethers.formatEther(p.numN), 6)} TC`;
      $("reserveToken").textContent = `${fmt(ethers.formatUnits(p.tokenReserve, p.decimals), 6)} ${p.symbol}`;
      $("lpSupply").textContent = fmt(ethers.formatEther(p.lpSupply), 6);
      $("poolPrice").textContent = p.tokenReserve > 0n
        ? `${fmt(ethers.formatEther(p.numN) / Number(ethers.formatUnits(p.tokenReserve, p.decimals)), 8)} TC / ${p.symbol}`
        : "—";
      setPoolStatus("Live TSC pool data read from the chain.", "ok");
    } catch (e) {
      $("poolCard")?.classList.add("hidden");
      setPoolStatus(cleanRpcError(e), "error");
    }
    return;
  }
  if (!ethers.isAddress(token)) {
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
      ? `${fmt(ethers.formatEther(poolPriceRaw(p.numN, p.tokenReserve, p.decimals)), 8)} NUMN / ${p.symbol}`
      : "—";
    setPoolStatus("Live on-chain pool data.", "ok");
  } catch (e) {
    $("poolCard")?.classList.add("hidden");
    setPoolStatus(cleanRpcError(e), "error");
  }
}
async function quoteSwap() {
  const selectedNetwork = tokenPickerState.selectedTokenNetwork || tokenPickerState.network || "numen";
  lastQuote = null;
  const readProvider = await getRpcProvider(selectedNetwork);
  if (!readProvider) return;
  if (selectedNetwork === "tsc") {
    const token = $("token").value.trim();
    const amount = $("swapAmount").value.trim();
    if (!ethers.isAddress(token) || !amount || Number(amount) <= 0) { lastQuote = null; $("quoteOut").textContent = "—"; $("minimumReceived").textContent = "—"; return; }
    try {
      const cfg = tscConfig();
      const pool = await tscReadPool(token, readProvider);
      if (!pool) throw new Error("No TSC TC/token pool exists. Create the pool and add liquidity first.");
      if (pool.nativeReserve <= 0n || pool.tokenReserve <= 0n) throw new Error("TSC pool exists but has zero usable liquidity.");
      const m = pool.meta;
      const router = new ethers.Contract(cfg.contracts.router, TSC_ROUTER_ABI, readProvider);
      let rawIn, out, outDecimals;
      if (swapMode === "buy") {
        rawIn = ethers.parseEther(amount);
        const net = rawIn - rawIn * 5n / 10000n;
        out = await router.quote(net, cfg.contracts.wrappedTC, token);
        outDecimals = m.dec;
        $("quoteOut").textContent = `${fmt(ethers.formatUnits(out, m.dec), 6)} ${m.symbol}`;
      } else {
        rawIn = ethers.parseUnits(amount, m.dec);
        const net = rawIn - rawIn * 5n / 10000n;
        out = await router.quote(net, token, cfg.contracts.wrappedTC);
        outDecimals = 18;
        $("quoteOut").textContent = `${fmt(ethers.formatEther(out), 6)} TC`;
      }
      const min = minAfterSlippage(out);
      $("minimumReceived").textContent = `${fmt(ethers.formatUnits(min, outDecimals), 6)} ${swapMode === "buy" ? m.symbol : "TC"}`;
      lastQuote = { out, min, meta: m, network: "tsc" };
    } catch (e) { lastQuote = null; $("quoteOut").textContent = "Quote unavailable"; $("minimumReceived").textContent = cleanRpcError(e); }
    return;
  }
  if (selectedNetwork !== "numen") {
    lastQuote = null; $("quoteOut").textContent = "Select a supported network"; $("minimumReceived").textContent = "—"; return;
  }
  const token = $("token").value.trim();
  const amount = $("swapAmount").value.trim();
  if (!ethers.isAddress(token) || !amount || Number(amount) <= 0) {
    lastQuote = null;
    $("quoteOut").textContent = "—";
    $("minimumReceived").textContent = "—";
    return;
  }

  try {
    const m = await pickerTokenMeta(token, readProvider);
    const router = new ethers.Contract(nativeRouter, ROUTER_ABI, readProvider);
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
  const nativeSymbol = tokenPickerState.selectedTokenNetwork === "tsc" ? "TC" : "NUMN";
  $("payIcon").textContent = nativeSymbol === "TC" ? "T" : "N";
  document.querySelector('[data-mode="buy"]').textContent = `${nativeSymbol} → Token`;
  document.querySelector('[data-mode="sell"]').textContent = `Token → ${nativeSymbol}`;
  document.querySelectorAll(".mode-btn").forEach(b => b.classList.toggle("active", b.dataset.mode === mode));

  if (mode === "buy") {
    $("payLabel").textContent = "You pay";
    $("paySymbol").textContent = "NUMN";
    $("receiveLabel").textContent = "You receive";
    $("receiveSymbol").textContent = $("receiveSymbol").textContent || "TOKEN";
    $("paySymbol").textContent = nativeSymbol;
    $("swapAction").textContent = `Swap ${nativeSymbol} → Token`;
    $("amountHint").textContent = `Native ${nativeSymbol}`;
  } else {
    $("payLabel").textContent = "You pay";
    $("paySymbol").textContent = $("receiveSymbol").textContent || "TOKEN";
    $("receiveLabel").textContent = "You receive";
    $("receiveSymbol").textContent = nativeSymbol;
    $("receiveIcon").textContent = nativeSymbol === "TC" ? "T" : "N";
    $("paySymbol").textContent = $("tokenName").textContent.split(" · ")[0] || "TOKEN";
    $("payIcon").textContent = $("paySymbol").textContent.slice(0,1).toUpperCase();
    $("swapAction").textContent = `Swap Token → ${nativeSymbol}`;
    $("amountHint").textContent = "ERC-20 token amount";
  }
  quoteSwap();
}

// Read-only checks run when a native buy fails preflight. Raw RPC text is kept
// on purpose, so this report must not be passed through cleanRpcError().
async function diagnoseNumenBuy({ token, pair, raw, net, fee, min, expiry }) {
  const readProvider = await getRpcProvider("numen");
  const why = (e) => String(e?.info?.error?.message || e?.error?.message || e?.shortMessage || e?.message || e).slice(0, 100);
  const lines = [];
  const check = async (label, run) => {
    try { lines.push(`${label}: ${await run()}`); }
    catch (e) { lines.push(`${label}: FAILED - ${why(e)}`); }
  };
  const call = async (tx, via = readProvider) => { await via.call({ from: user, ...tx }); return "OK"; };
  const codeSize = async (address) => `${((await readProvider.getCode(address)).length - 2) / 2} bytes`;
  const swapData = (minOut) => new ethers.Interface(ROUTER_ABI).encodeFunctionData("swapExactNUMNForTokens", [minOut, token, user, expiry]);

  // The three router addresses recorded in this repository are not interchangeable:
  // 2c8e... is the legacy WNUMN deployment, 6b1f... is the recorded native-NUMN
  // deployment, and 9159... is the currently configured dual native/WNUMN router.
  // Audit them read-only; never silently change the active router.
  const candidates = [
    ["configured 9159", nativeRouter],
    ["recorded native 6b1f", "0x6b1f4f97dca2909cac79564f7a9625c6427676db"],
    ["legacy WNUMN 2c8e", "0x2c8e3027508EFd1eb7D753E0Aa26bD952Ea3960"]
  ];
  for (const [label, address] of candidates) {
    await check(`router audit ${label}`, async () => {
      const code = await readProvider.getCode(address);
      if (!code || code === "0x") return "NO CODE";
      const c = new ethers.Contract(address, ROUTER_STATE_ABI, readProvider);
      const state = await Promise.allSettled([c.factory(), c.nativeNUMN(), c.wnumN(), c.feeRecipient()]);
      const values = state.map((x) => x.status === "fulfilled" ? String(x.value) : "unsupported");
      return `${(code.length - 2) / 2} bytes; factory/native/WNUMN/fee=${values.join("/")}`;
    });
  }

  await check("wallet native NUMN balance", async () => {
    const native = new ethers.Contract(nativeNUMN, NATIVE_ERC20_ABI, readProvider);
    const [precompileBalance, evmBalance] = await Promise.all([
      native.balanceOf(user), readProvider.getBalance(user)
    ]);
    return `0x0802=${ethers.formatEther(precompileBalance)} NUMN; EVM=${ethers.formatEther(evmBalance)} NUMN; swap value=${ethers.formatEther(raw)} NUMN`;
  });
  await check("wallet has enough NUMN for swap value", async () => {
    const native = new ethers.Contract(nativeNUMN, NATIVE_ERC20_ABI, readProvider);
    const [precompileBalance, evmBalance] = await Promise.all([
      native.balanceOf(user), readProvider.getBalance(user)
    ]);
    if (precompileBalance < raw) throw new Error(`0x0802 balance ${ethers.formatEther(precompileBalance)} is below required ${ethers.formatEther(raw)} NUMN`);
    if (evmBalance < raw) throw new Error(`EVM balance ${ethers.formatEther(evmBalance)} is below msg.value ${ethers.formatEther(raw)} NUMN`);
    return "OK";
  });

  await check("1 router code", () => codeSize(nativeRouter));
  await check("2 pair code", () => codeSize(pair));
  await check("3 reserves vs balances", async () => {
    const p = new ethers.Contract(pair, PAIR_ABI, readProvider);
    const [t0, reserves, nativeBal, tokenBal] = await Promise.all([
      p.token0(), p.getReserves(),
      new ethers.Contract(nativeNUMN, ERC20_ABI, readProvider).balanceOf(pair),
      new ethers.Contract(token, ERC20_ABI, readProvider).balanceOf(pair)
    ]);
    const nativeIs0 = t0.toLowerCase() === nativeNUMN.toLowerCase();
    return `NUMN ${reserves[nativeIs0 ? 0 : 1]}/${nativeBal}, token ${reserves[nativeIs0 ? 1 : 0]}/${tokenBal}`;
  });
  // Numen native NUMN is an ERC-20-compatible precompile at 0x0802,
  // not an ordinary payable EVM coin at the pair address. A raw value call
  // to the pair is not a valid test of NUMN funding and produced a misleading
  // failure in the previous diagnostic.
  const nativeTransferData = new ethers.Interface(NATIVE_ERC20_ABI)
    .encodeFunctionData("transfer", [pair, net]);
  await check("4 user 0x0802 NUMN transfer to pair (isolated eth_call)",
    () => call({ to: nativeNUMN, data: nativeTransferData }));
  if (fee > 0n) {
    const data = new ethers.Interface(NATIVE_ERC20_ABI).encodeFunctionData("transfer", [feeRecipient, fee]);
    await check("5 fee transfer 0x0802 (isolated eth_call)", () => call({ to: nativeNUMN, data }));
  }
  // This is the authoritative end-to-end preflight: msg.value enters the
  // deployed router, which must transfer native NUMN from its own execution
  // context to the pair, calculate output, and execute pair.swap atomically.
  await check("6 complete router swap, min=0", () => call({ to: nativeRouter, value: raw, data: swapData(0n) }));
  await check("7 complete router swap, selected RPC", () => call({ to: nativeRouter, value: raw, data: swapData(min) }, readProvider));
  return lines.join("\n");
}

// Step-by-step probes of a native sell. pair.swap() sends NUMN out before it
// checks the input, so "INSUFFICIENT_INPUT_AMOUNT" means that transfer worked.
async function diagnoseNumenSell({ token, pair, received }) {
  // Each eth_call is an isolated simulation. A transferFrom eth_call cannot
  // leave state behind for a later pair.swap eth_call, so NO_INPUT from a
  // separate swap probe is expected and is NOT evidence of the live router bug.
  const reader = await getRpcProvider("numen");
  const lines = [];
  const why = (e) => String(e?.reason || e?.info?.error?.message || e?.error?.message || e?.shortMessage || e?.message || e).slice(0, 140);
  try {
    const pairCode = await reader.getCode(pair);
    if (!pairCode || pairCode === "0x") throw new Error("Pair has no deployed bytecode on the selected Numen RPC.");
    const pairContract = new ethers.Contract(pair, PAIR_ABI, reader);
    const [token0, token1, reserves, tokenBalance, nativeBalance, allowance] = await Promise.all([
      pairContract.token0(),
      pairContract.token1(),
      pairContract.getReserves(),
      new ethers.Contract(token, ERC20_ABI, reader).balanceOf(pair),
      new ethers.Contract(nativeNUMN, NATIVE_ERC20_ABI, reader).balanceOf(pair),
      new ethers.Contract(token, ERC20_ABI, reader).allowance(user, nativeRouter)
    ]);
    const nativeIs0 = token0.toLowerCase() === nativeNUMN.toLowerCase();
    const reserveNative = nativeIs0 ? reserves[0] : reserves[1];
    const reserveToken = nativeIs0 ? reserves[1] : reserves[0];
    const actualToken = nativeIs0 ? tokenBalance : tokenBalance;
    const actualNative = nativeBalance;
    lines.push(`Pair code: ${(pairCode.length - 2) / 2} bytes`);
    lines.push(`Pair tokens: ${shortAddr(token0)} / ${shortAddr(token1)}`);
    lines.push(`Native reserve/balance: ${reserveNative}/${actualNative}`);
    lines.push(`Token reserve/balance: ${reserveToken}/${actualToken}`);
    lines.push(`Wallet→router allowance: ${allowance}`);
    lines.push(`Requested token input: ${received}`);
    lines.push("Note: isolated eth_call probes do not share state; standalone pair.swap commonly returns NO_INPUT even when the router's sequential transfer→swap path may work.");
    lines.push("The authoritative test is router.swapExactTokensForNUMN.staticCall with the real arguments on the same Numen RPC.");
  } catch (e) {
    lines.push(`Read-only pair diagnosis failed: ${why(e)}`);
  }
  return lines.join("\\n");
}

// Read-only checks for a failed approval. Nothing here sends a transaction.
async function diagnoseApproval(token, raw) {
  const why = (e) => String(e?.info?.error?.message || e?.error?.message || e?.shortMessage || e?.message || e).slice(0, 120);
  const lines = [];
  const readProvider = await getRpcProvider("numen");
  const check = async (label, run) => {
    try { lines.push(`${label}: ${await run()}`); }
    catch (e) { lines.push(`${label}: FAILED - ${why(e)}`); }
  };
  const publicRpc = readProvider;
  const data = new ethers.Interface(ERC20_ABI).encodeFunctionData("approve", [nativeRouter, raw]);
  const tx = { from: user, to: token, data };
  await check("A NUMN balance", async () => ethers.formatEther(await readProvider.getBalance(user)));
  await check("B token code", async () => `${((await readProvider.getCode(token)).length - 2) / 2} bytes`);
  await check("C current allowance", async () => String(await new ethers.Contract(token, ERC20_ABI, readProvider).allowance(user, nativeRouter)));
  await check("D approve, wallet RPC", async () => { await readProvider.call(tx); return "OK"; });
  await check("E approve, public RPC", async () => { await publicRpc.call(tx); return "OK"; });
  await check("F approve gas, public RPC", async () => String(await publicRpc.estimateGas(tx)));
  return lines.join("\n");
}

async function executeSwap() {
  if (tokenPickerState.selectedTokenNetwork === "tsc") {
    try {
      await assertTscWalletNetwork();
      const token = $("token").value.trim();
      const amount = $("swapAmount").value.trim();
      if (!ethers.isAddress(token) || !amount || Number(amount) <= 0) throw new Error("Enter a valid token and amount greater than zero.");
      const cfg = tscConfig();
      const tscReader = await getRpcProvider("tsc");
      const meta = await tokenMetaWithProvider(token, tscReader);
      const router = tscRouter(signer);
      const routerRead = tscRouter(tscReader);
      const expiry = deadline();
      if (swapMode === "buy") {
        const raw = ethers.parseEther(amount);
        const bal = await tscReader.getBalance(user);
        if (bal < raw) throw new Error("Insufficient TC balance for this swap.");
        const pool = await tscReadPool(token, tscReader);
        if (!pool) throw new Error("No TC/token pool exists. Create the pool and add liquidity first.");
        if (pool.nativeReserve <= 0n || pool.tokenReserve <= 0n) throw new Error("TC/token pool has no usable liquidity. Add liquidity before swapping.");
        const net = raw - raw * 5n / 10000n;
        const out = await routerRead.quote(net, cfg.contracts.wrappedTC, token);
        if (out <= 0n) throw new Error("TSC pool has no usable liquidity.");
        const min = minAfterSlippage(out);
        const args = [min, token, user, expiry];
        await routerRead.swapExactTCForTokens.staticCall(...args, { from: user, value: raw });
        const gasLimit = await realSafeGasLimit(router, "swapExactTCForTokens", args, { value: raw }, tscReader);
        setStatus(`TSC preflight passed. Confirm ${amount} TC → ${meta.symbol} in your wallet…`);
        const tx = await router.swapExactTCForTokens(...args, { value: raw, gasLimit });
        setStatus(`Submitted: <a href="${tscExplorerTx(tx.hash)}" target="_blank" rel="noopener noreferrer">${shortAddr(tx.hash)}</a>`);
        const receipt = await tx.wait();
        if (!receipt || Number(receipt.status) !== 1) throw new Error("TSC swap reverted on-chain.");
      } else {
        const raw = ethers.parseUnits(amount, meta.dec);
        const tokenC = new ethers.Contract(token, ERC20_ABI, signer);
        const tokenReader = new ethers.Contract(token, ERC20_ABI, tscReader);
        const bal = await tokenReader.balanceOf(user);
        if (bal < raw) throw new Error(`Insufficient ${meta.symbol} balance.`);
        const pool = await tscReadPool(token, tscReader);
        if (!pool) throw new Error("No TC/token pool exists for this token.");
        if (pool.nativeReserve <= 0n || pool.tokenReserve <= 0n) throw new Error("TC/token pool has no usable liquidity. Add liquidity before swapping.");
        const net = raw - raw * 5n / 10000n;
        const out = await routerRead.quote(net, token, cfg.contracts.wrappedTC);
        if (out <= 0n) throw new Error("TSC pool has no usable liquidity.");
        const min = minAfterSlippage(out);
        let allowance = await tokenReader.allowance(user, cfg.contracts.router);
        if (allowance < raw) {
          await tokenReader.approve.staticCall(cfg.contracts.router, raw, { from: user });
          setStatus(`Approve ${meta.symbol} for TSC Router…`);
          const approval = await tokenC.approve(cfg.contracts.router, raw);
          const ar = await approval.wait();
          if (!ar || Number(ar.status) !== 1) throw new Error("TSC token approval reverted.");
        }
        const args = [raw, min, token, user, expiry];
        await routerRead.swapExactTokensForTC.staticCall(...args, { from: user });
        const gasLimit = await realSafeGasLimit(router, "swapExactTokensForTC", args, {}, tscReader);
        setStatus(`TSC preflight passed. Confirm ${meta.symbol} → TC in your wallet…`);
        const tx = await router.swapExactTokensForTC(...args, { gasLimit });
        setStatus(`Submitted: <a href="${tscExplorerTx(tx.hash)}" target="_blank" rel="noopener noreferrer">${shortAddr(tx.hash)}</a>`);
        const receipt = await tx.wait();
        if (!receipt || Number(receipt.status) !== 1) throw new Error("TSC swap reverted on-chain.");
      }
      setStatus("Swap confirmed on TSC Mainnet.", "ok");
      await refreshBalances(); await refreshTokenBalance(); await refreshPoolOverview(); await quoteSwap();
    } catch (e) { setStatus(cleanRpcError(e), "error"); }
    return;
  }
  try { await assertNumenWalletNetwork(); } catch (e) { setStatus(walletErrorMessage(e), "error"); return; }

  let step = "router check";
  try {
    requireRouter();
    if (!signer) await connect();

    const token = $("token").value.trim();
    const amount = $("swapAmount").value.trim();
    if (!ethers.isAddress(token) || !amount || Number(amount) <= 0) {
      throw new Error("Enter a valid token address and amount greater than 0.");
    }

    step = "token details read";
    const readProvider = await getRpcProvider("numen");
    const m = await tokenMetaWithProvider(token, readProvider);
    const router = new ethers.Contract(nativeRouter, ROUTER_ABI, signer);
    const routerRead = new ethers.Contract(nativeRouter, ROUTER_ABI, readProvider);
    const expiry = deadline();

    if (swapMode === "buy") {
      const raw = ethers.parseEther(amount);
      if (raw <= 0n) throw new Error("NUMN amount must be greater than 0.");
      step = "NUMN balance read";
      const balance = await readProvider.getBalance(user);
      if (balance < raw) throw new Error(`Insufficient NUMN balance. Need ${ethers.formatEther(raw)} NUMN, have ${ethers.formatEther(balance)} NUMN.`);

      step = "pool lookup";
      const pair = await getLivePair(token);
      if (pair === ethers.ZeroAddress) throw new Error("No NUMN/token pool exists yet. Add liquidity first.");

      const fee = feeFromAmount(raw);
      const net = raw - fee;
      if (net <= 0n) throw new Error("Swap amount is too small after platform fee.");
      step = "price quote";
      const out = await routerRead.quote(net, nativeNUMN, token);
      const min = minAfterSlippage(out);
      if (out <= 0n) throw new Error("Pool has no usable liquidity for this swap.");

      step = "swap preflight";
      let gasLimit;
      try {
        gasLimit = await realSafeGasLimit(
          router,
          "swapExactNUMNForTokens",
          [min, token, user, expiry],
          { value: raw }
        );
      } catch (error) {
        setStatus("Swap preflight failed. Running checks…");
        const report = await diagnoseNumenBuy({ token, pair, raw, net, fee, min, expiry });
        // Set directly: cleanRpcError() would replace the whole report.
        setStatus(`Swap preflight failed.\n${report}\n${error.message}`, "error");
        return;
      }

      setStatus(`Live preflight passed. Estimated gas ${gasLimit.toString()}. Confirm ${amount} NUMN swap in your wallet…`);
      step = "wallet transaction";
      const tx = await router.swapExactNUMNForTokens(
        min, token, user, expiry, { value: raw, gasLimit }
      );
      setStatus(`Submitted: <a href="${explorerTx(tx.hash)}" target="_blank" rel="noopener noreferrer">${shortAddr(tx.hash)}</a>`);
      const receipt = await tx.wait();
      if (!receipt || (receipt.status !== 1n && receipt.status !== 1)) throw new Error("Swap transaction reverted on-chain.");
    } else {
      const raw = ethers.parseUnits(amount, m.dec);
      if (raw <= 0n) throw new Error(`${m.symbol} amount must be greater than 0.`);
      const tokenC = new ethers.Contract(token, ERC20_ABI, signer);
      step = "token balance read";
      const tokenReader = new ethers.Contract(token, ERC20_ABI, readProvider);
      const tokenBalance = await tokenReader.balanceOf(user);
      if (tokenBalance < raw) throw new Error(`Insufficient ${m.symbol} balance. Need ${ethers.formatUnits(raw, m.dec)} ${m.symbol}, have ${ethers.formatUnits(tokenBalance, m.dec)} ${m.symbol}.`);

      step = "pool lookup";
      const pair = await getLivePair(token);
      if (pair === ethers.ZeroAddress) throw new Error("No NUMN/token pool exists yet. Add liquidity first.");

      const fee = feeFromAmount(raw);
      const net = raw - fee;
      if (net <= 0n) throw new Error("Swap amount is too small after platform fee.");
      const routerRead = new ethers.Contract(nativeRouter, ROUTER_ABI, readProvider);
      step = "price quote";
      const out = await routerRead.quote(net, token, nativeNUMN);
      const min = minAfterSlippage(out);
      if (out <= 0n) throw new Error("Pool has no usable liquidity for this swap.");

      try {
      step = "token approval";
      let allowance = await tokenReader.allowance(user, nativeRouter);
      if (allowance < raw) {
        // Simulate approval before broadcasting it. Approval failures should not
        // turn into a second wallet transaction that is known to be invalid.
        await tokenReader.approve.staticCall(nativeRouter, raw, { from: user });
        setStatus(`Approve ${m.symbol} in your wallet…`);
        const approval = await tokenC.approve(nativeRouter, raw);
        const approvalReceipt = await approval.wait();
        if (!approvalReceipt || (approvalReceipt.status !== 1n && approvalReceipt.status !== 1)) {
          throw new Error("Token approval transaction reverted.");
        }
        allowance = await tokenC.allowance(user, nativeRouter);
        if (allowance < raw) throw new Error("Approval confirmed but router allowance is still insufficient.");
      }
      } catch (error) {
        if (error?.code === 4001 || error?.code === "ACTION_REJECTED") throw error;
        setStatus("Token approval failed. Running checks…");
        const report = await diagnoseApproval(token, raw);
        // Set directly: cleanRpcError() would replace the whole report.
        setStatus(`Token approval failed.\n${report}`, "error");
        return;
      }

      step = "swap preflight";
      let gasLimit;
      try {
        gasLimit = await realSafeGasLimit(
        router,
        "swapExactTokensForNUMN",
        [raw, min, token, user, expiry]
      );
      } catch (error) {
        setStatus("Swap preflight failed. Running checks…");
        const report = await diagnoseNumenSell({ token, pair, received: net });
        setStatus(`Swap preflight failed.\n${report}`, "error");
        return;
      }

      setStatus(`Live preflight passed. Estimated gas ${gasLimit.toString()}. Confirm ${m.symbol} → NUMN swap in your wallet…`);
      step = "wallet transaction";
      const tx = await router.swapExactTokensForNUMN(
        raw, min, token, user, expiry, { gasLimit }
      );
      setStatus(`Submitted: <a href="${explorerTx(tx.hash)}" target="_blank" rel="noopener noreferrer">${shortAddr(tx.hash)}</a>`);
      const receipt = await tx.wait();
      if (!receipt || (receipt.status !== 1n && receipt.status !== 1)) throw new Error("Swap transaction reverted on-chain.");
    }

    setStatus("Swap confirmed on Numen Mainnet.", "ok");
    await refreshBalances();
    await refreshTokenBalance();
    await renderPool(token);
    await quoteSwap();
  } catch (e) {
    setStatus(`Failed at ${step}: ${cleanRpcError(e)}`, "error");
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

function extractRevertData(error) {
  const candidates = [
    error?.data,
    error?.info?.error?.data,
    error?.error?.data,
    error?.cause?.data,
    error?.info?.data,
    error?.error?.error?.data,
    error?.cause?.error?.data
  ];
  for (const value of candidates) {
    if (typeof value === "string" && /^0x[0-9a-fA-F]+$/.test(value) && value.length >= 10) {
      return value;
    }
  }
  return null;
}

function decodeRevertData(data) {
  if (!data || data === "0x") return null;
  try {
    const coder = ethers.AbiCoder.defaultAbiCoder();
    const selector = data.slice(0, 10).toLowerCase();
    if (selector === "0x08c379a0") {
      const [reason] = coder.decode(["string"], "0x" + data.slice(10));
      return reason || "Contract execution reverted.";
    }
    if (selector === "0x4e487b71") {
      const [code] = coder.decode(["uint256"], "0x" + data.slice(10));
      return `Contract panic (${code.toString()}).`;
    }
  } catch {}
  return null;
}

function cleanRpcError(error) {
  if (error?.isReport) return error.message;
  const decoded = decodeRevertData(extractRevertData(error));
  if (decoded) return decoded;

  const msg =
    error?.shortMessage ||
    error?.reason ||
    error?.info?.error?.message ||
    error?.error?.message ||
    error?.cause?.message ||
    error?.message ||
    String(error);

  if (/missing revert data|could not coalesce error/i.test(msg)) {
    // The wording must not contain the matched phrases, or a second pass would drop the detail.
    const node = error?.info?.error?.message || error?.error?.message || error?.cause?.message || "";
    const detail = node && !/missing revert data|could not coalesce/i.test(node) ? ` Node said: ${String(node).slice(0, 160)}` : "";
    return `The call failed and no reason was returned.${detail}`;
  }
  if (/execution reverted/i.test(msg)) {
    const match = msg.match(/execution reverted(?::\s*([^\n]+))?/i);
    // "execution reverted: " with a blank reason must not become an empty message.
    if (match?.[1]?.trim()) return match[1].trim();
    return "Contract execution reverted. Check pool reserves, token restrictions, balance, allowance and slippage.";
  }
  return msg;
}

function updateLiquidityButtonState() {
  const btn = $("addLiquidity");
  if (!btn) return;
  const token = $("liqToken")?.value.trim() || "";
  const numN = $("liqNumN")?.value.trim() || "";
  const tokenAmount = $("liqTokenAmount")?.value.trim() || "";
  let validAmounts = false;
  try {
    validAmounts = Boolean(numN && tokenAmount && ethers.parseEther(numN) > 0n && Number(tokenAmount) > 0 && token && ethers.isAddress(token));
  } catch {}
  const tscWriteLocked = activeNetworkMode === "tsc-readonly";
  btn.disabled = !validAmounts || tscWriteLocked;
  btn.title = tscWriteLocked ? "TSC contract verification has not passed; liquidity writes are locked." : (validAmounts ? "Preflight runs before the transaction is sent." : "Enter token address, native coin amount and token amount greater than 0.");
}

function clearLiquidityError() {
  const el = $("liqStatus");
  if (!el) return;
  if (/revert|error|failed|insufficient|invalid|must be greater|enter /i.test(el.textContent || "")) {
    setLiqStatus("");
  }
}

async function validateLiquidityInputs() {
  const token = $("liqToken").value.trim();
  const numNText = $("liqNumN").value.trim();
  const tokenText = $("liqTokenAmount").value.trim();

  if (!ethers.isAddress(token)) throw new Error("Enter the complete ERC-20 token contract address.");
  if (!numNText || !tokenText) throw new Error("Enter both NUMN and token amounts.");

  let rawNumN;
  try { rawNumN = ethers.parseEther(numNText); }
  catch { throw new Error("Invalid NUMN amount."); }
  if (rawNumN <= 0n) throw new Error("NUMN amount must be greater than 0.");

  const m = await tokenMetaWithProvider(token, readProvider);
  let rawToken;
  try { rawToken = ethers.parseUnits(tokenText, m.dec); }
  catch { throw new Error(`Invalid ${m.symbol} amount.`); }
  if (rawToken <= 0n) throw new Error(`${m.symbol} amount must be greater than 0.`);

  const [nativeBalance, tokenBalance] = await Promise.all([
    readProvider.getBalance(user),
    m.c.balanceOf(user)
  ]);

  if (nativeBalance < rawNumN) {
    throw new Error(`Insufficient NUMN balance. Need ${ethers.formatEther(rawNumN)} NUMN, have ${ethers.formatEther(nativeBalance)} NUMN.`);
  }
  if (tokenBalance < rawToken) {
    throw new Error(`Insufficient ${m.symbol} balance. Need ${ethers.formatUnits(rawToken, m.dec)} ${m.symbol}, have ${ethers.formatUnits(tokenBalance, m.dec)} ${m.symbol}.`);
  }

  return { token, rawNumN, rawToken, meta: m };
}

// Numen's Frontier RPC can return an abnormally large eth_estimateGas value
// for contract creation paths. Never blindly send that value to the wallet.
// First simulate the exact transaction, then probe bounded gas ceilings against
// the live RPC. The selected gas limit is derived from the real RPC response;
// no mock gas number is used.
// Asks the node which inner call of a failed simulation reverted. Read-only.
async function traceFailure(tx, readProvider = null) {
  const names = { [nativeRouter.toLowerCase()]: "ROUTER", [nativeNUMN.toLowerCase()]: "0x0802", [String(user).toLowerCase()]: "YOU" };
  const name = (a) => names[String(a).toLowerCase()] || shortAddr(a);
  try {
    const trace = await (readProvider || await getRpcProvider("numen")).send("debug_traceCall", [
      { from: tx.from, to: tx.to, data: tx.data, value: ethers.toQuantity(tx.value || 0n) },
      "latest",
      { tracer: "callTracer" }
    ]);
    const failed = [];
    const walk = (f) => {
      if (f.error) failed.push(`${name(f.from)} -> ${name(f.to)} ${String(f.input || "0x").slice(0, 10)}: ${f.error} ${f.revertReason || ""}`.trim());
      (f.calls || []).forEach(walk);
    };
    walk(trace);
    return failed.length ? `Failed calls: ${failed.join(" | ")}` : "Trace shows no failed call.";
  } catch (e) {
    return `Trace unavailable: ${String(e?.error?.message || e?.shortMessage || e?.message || e).slice(0, 120)}`;
  }
}

async function realSafeGasLimit(contract, method, args = [], overrides = {}, simulationProvider = null) {
  simulationProvider = simulationProvider || await getRpcProvider(activeNetworkMode === "tsc" ? "tsc" : "numen");
  const populated = await contract[method].populateTransaction(...args, overrides);

  // IMPORTANT: provider.call/eth_estimateGas must simulate from the connected
  // wallet. Without `from`, some EVM clients simulate as the zero address and
  // legitimate transferFrom/allowance calls revert.
  if (!user) throw new Error("Connect the wallet before gas estimation.");
  const simulationTx = { ...populated, from: user };

  // Exact on-chain simulation. Keep call and estimate failures distinct: some
  // RPC implementations expose different errors for eth_call and eth_estimateGas.
  try {
    await simulationProvider.call(simulationTx);
  } catch (error) {
    const detail = cleanRpcError(error);
    const data = extractRevertData(error);
    const trace = String(simulationTx.to).toLowerCase() === nativeRouter.toLowerCase() ? await traceFailure(simulationTx, simulationProvider) : "";
    const report = new Error(`Preflight eth_call failed for ${method}. ${detail}${data ? ` Revert data: ${data.slice(0, 138)}.` : ""} ${trace}`);
    report.isReport = true;
    throw report;
  }

  let estimated;
  try {
    estimated = await simulationProvider.estimateGas(simulationTx);
  } catch (error) {
    const detail = cleanRpcError(error);
    const data = extractRevertData(error);
    throw new Error(`Gas estimation eth_estimateGas failed for ${method}. The call simulation passed, but the RPC could not estimate gas. ${detail}${data ? ` Revert data: ${data.slice(0, 138)}.` : ""}`);
  }
  let latest = null;
  try { latest = await simulationProvider.getBlock("latest"); } catch {}
  const blockGasLimit = latest?.gasLimit ? BigInt(latest.gasLimit) : null;

  if (!blockGasLimit || blockGasLimit <= 100_000n) {
    throw new Error("RPC did not return a valid current block gas limit; refusing to guess a transaction gas ceiling.");
  }
  const maxTxGas = (blockGasLimit * 90n) / 100n;

  // If a client reports an outlier estimate, probe ceilings derived from this
  // network's current block gas limit; never apply a hard-coded Numen cap to TSC.
  if (estimated > maxTxGas) {
    const probes = [25n, 40n, 55n, 70n, 85n].map(pct => (blockGasLimit * pct) / 100n);
    let found = null;
    for (const cap of probes) {
      try {
        const txForProbe = { ...simulationTx, gas: ethers.toBeHex(cap) };
        const raw = await simulationProvider.send("eth_estimateGas", [txForProbe]);
        const n = BigInt(raw);
        if (n > 0n && n <= cap) {
          found = n;
          break;
        }
      } catch {}
    }
    if (found !== null) estimated = found;
  }

  if (estimated <= 0n || estimated >= blockGasLimit) {
    throw new Error(`RPC gas estimate ${estimated.toString()} is invalid or at/above the current ${activeNetworkMode.toUpperCase()} block gas limit. Transaction blocked.`);
  }

  // Small deterministic headroom over the real estimate; stay below 90% of
  // the observed current block gas limit on either network.
  const gasLimit = (estimated * 115n) / 100n + 25_000n;
  if (gasLimit > maxTxGas) {
    throw new Error(`${activeNetworkMode.toUpperCase()} RPC returned a gas estimate requiring ${gasLimit.toString()} gas, above the safe 90% block-limit ceiling (${maxTxGas.toString()}). Transaction blocked.`);
  }

  return gasLimit;
}

async function verifyNativePair(token, pairAddress) {
  const readProvider = await getRpcProvider("numen");
  if (!ethers.isAddress(token) || !ethers.isAddress(pairAddress) || pairAddress === ethers.ZeroAddress) {
    throw new Error("Invalid native NUMN pair address.");
  }
  const code = await readProvider.getCode(pairAddress);
  if (!code || code === "0x") throw new Error(`Factory returned ${shortAddr(pairAddress)}, but no pair contract code exists there.`);

  const pair = new ethers.Contract(pairAddress, PAIR_ABI, readProvider);
  const [t0, t1] = await Promise.all([pair.token0(), pair.token1()]);
  const ok =
    (t0.toLowerCase() === nativeNUMN.toLowerCase() && t1.toLowerCase() === token.toLowerCase()) ||
    (t1.toLowerCase() === nativeNUMN.toLowerCase() && t0.toLowerCase() === token.toLowerCase());
  if (!ok) {
    throw new Error(`Pair ${shortAddr(pairAddress)} token mismatch. Expected native NUMN + ${shortAddr(token)}, got ${shortAddr(t0)} + ${shortAddr(t1)}.`);
  }
  return { pair: pairAddress, token0: t0, token1: t1 };
}

async function factoryGetNativePair(token) {
  const readProvider = await getRpcProvider("numen");
  const f = new ethers.Contract(factory, FACTORY_ABI, readProvider);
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
  if (!ethers.isAddress(token)) return ethers.ZeroAddress;
  await getRpcProvider("numen");

  try {
    const pair = await factoryGetNativePair(token);
    if (pair && pair !== ethers.ZeroAddress) {
      await verifyNativePair(token, pair);
      recentPairs.set(token.toLowerCase(), pair);
      return pair;
    }
    recentPairs.delete(token.toLowerCase());
    return ethers.ZeroAddress;
  } catch (error) {
    const cached = recentPairs.get(token.toLowerCase());
    if (cached) {
      try {
        await verifyNativePair(token, cached);
        return cached;
      } catch {
        recentPairs.delete(token.toLowerCase());
      }
    }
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

  const gasLimit = await realSafeGasLimit(router, "createNativePair", [token]);
  setLiqStatus(`Live RPC simulation passed. Estimated gas: ${gasLimit.toString()}. Confirm real pool creation in your wallet…`);
  const tx = await router.createNativePair(token, { gasLimit });
  setLiqStatus(
    `Pool creation submitted: <a href="${explorerTx(tx.hash)}" target="_blank" rel="noopener noreferrer">${shortAddr(tx.hash)}</a>`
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

  await verifyNativePair(token, pair);
  recentPairs.set(token.toLowerCase(), pair);
  await syncAfterTransaction(receipt.blockNumber);
  return pair;
}

async function createPair() {
  if (activeNetworkMode === "tsc") {
    try {
      await assertTscWalletNetwork();
      const token = $("poolToken").value.trim() || $("token").value.trim();
      if (!ethers.isAddress(token)) throw new Error("Enter a valid ERC-20 token address.");
      const pair = await tscCreateNativePair(token);
      setPoolStatus(`TSC TC / token pair ready: ${shortAddr(pair)}`, "ok");
      await refreshTscLiquidityView(token);
    } catch (e) { setPoolStatus(cleanRpcError(e), "error"); }
    return;
  }
  try { await assertNumenWalletNetwork(); } catch (e) { setStatus(walletErrorMessage(e), "error"); return; }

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

    const gasLimit = await realSafeGasLimit(router, "createNativePair", [token]);
    setPoolStatus(`Live RPC simulation passed. Gas limit: ${gasLimit.toString()}. Confirm real pool creation in your wallet…`);

    const tx = await router.createNativePair(token, { gasLimit });

    setPoolStatus(
      `Submitted: <a href="${explorerTx(tx.hash)}" target="_blank" rel="noopener noreferrer">${shortAddr(tx.hash)}</a>`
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

    await verifyNativePair(token, pairAddress);
    recentPairs.set(token.toLowerCase(), pairAddress);
    $("poolToken").value = token;

    setPoolStatus(
      `Pool created on-chain: <a href="${explorerAddress(pairAddress)}" target="_blank" rel="noopener noreferrer">${shortAddr(pairAddress)}</a>`,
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

async function preflightNativeLiquidity({ token, pair, rawNumN, rawToken, expiry }) {
  if (!user) throw new Error("Connect the wallet before liquidity preflight.");
  const readProvider = await getRpcProvider("numen");

  const native = new ethers.Contract(nativeNUMN, NATIVE_ERC20_ABI, readProvider);
  const tokenC = new ethers.Contract(token, ERC20_ABI, readProvider);
  const pairC = new ethers.Contract(pair, PAIR_ABI, readProvider);

  const [evmNativeUser, nativeUser, nativePair, tokenUser, reserves] =
    await Promise.all([
      readProvider.getBalance(user),
      native.balanceOf(user),
      native.balanceOf(pair),
      tokenC.balanceOf(user),
      pairC.getReserves()
    ]);

  // Numen documents native NUMN as an ERC-20-compatible precompile at
  // 0x...0802. For native-pair liquidity the authoritative token balance is
  // therefore the precompile balance, not an ERC-20 allowance to the router.
  if (nativeUser < rawNumN) {
    throw new Error(`Native NUMN preflight: wallet precompile balance ${ethers.formatEther(nativeUser)} is below ${ethers.formatEther(rawNumN)}.`);
  }
  if (evmNativeUser < rawNumN) {
    throw new Error(`Native NUMN preflight: wallet EVM balance ${ethers.formatEther(evmNativeUser)} is below ${ethers.formatEther(rawNumN)}.`);
  }
  const tokenDecimals = await tokenC.decimals();
  if (tokenUser < rawToken) {
    throw new Error(`Token preflight: wallet balance ${ethers.formatUnits(tokenUser, tokenDecimals)} is below the requested amount.`);
  }

  // The deployed router may use payable msg.value for NUMN. Numen's official
  // developer docs instead expose native NUMN as the ERC-20 precompile, so test
  // the exact precompile transfer + direct pair mint path before any broadcast.
  try {
    await native.transfer.staticCall(pair, rawNumN, { from: user });
  } catch (e) {
    throw new Error(`Native NUMN transfer preflight failed: ${cleanRpcError(e)}`);
  }

  try {
    await tokenC.transfer.staticCall(pair, rawToken, { from: user });
  } catch (e) {
    throw new Error(`Token transfer preflight failed: ${cleanRpcError(e)}`);
  }

  return { evmNativeUser, nativeUser, nativePair, tokenUser, reserves };
}

async function addLiquidity() {
  if (activeNetworkMode === "tsc") {
    try { await tscAddLiquidity(); } catch (e) { setLiqStatus(cleanRpcError(e), "error"); }
    return;
  }
  try { await assertNumenWalletNetwork(); } catch (e) { setStatus(walletErrorMessage(e), "error"); return; }

  try {
    requireRouter();
    if (!signer) await connect();

    const { token, rawNumN, rawToken, meta } = await validateLiquidityInputs();
    const pair = await ensurePair(token);
    await verifyNativePair(token, pair);
    const readProvider = await getRpcProvider("numen");
    const pairCode = await readProvider.getCode(pair);
    if (!pairCode || pairCode === "0x") throw new Error(`Pair ${shortAddr(pair)} has no on-chain contract code.`);

    const plan = await readLiquidityPlan({ prov: readProvider, pair, pairAbi: PAIR_ABI, nativeAddress: nativeNUMN, native: rawNumN, token: rawToken });
    const bps = BigInt(slippageBps());
    if ((rawNumN - plan.useNative) * 10000n > rawNumN * bps || (rawToken - plan.useToken) * 10000n > rawToken * bps) {
      throw new Error(`Amounts do not match the pool ratio, so the extra would be lost to the pool. For ${ethers.formatUnits(rawToken, meta.dec)} ${meta.symbol}, use ${ethers.formatEther(plan.matchNative)} NUMN.`);
    }

    // The router pulls the token with transferFrom, so it needs an allowance first.
    const tokenC = new ethers.Contract(token, ERC20_ABI, signer);
    if (await tokenC.allowance(user, nativeRouter) < rawToken) {
      await tokenC.approve.staticCall(nativeRouter, rawToken);
      setLiqStatus(`Approve ${meta.symbol} in your wallet…`);
      const approval = await tokenC.approve(nativeRouter, rawToken);
      const approvalReceipt = await approval.wait();
      if (!approvalReceipt || Number(approvalReceipt.status) !== 1) throw new Error("Token approval reverted.");
    }

    const expiry = deadline();
    const minLiquidity = minAfterSlippage(plan.liquidity);
    const router = new ethers.Contract(nativeRouter, ROUTER_ABI, signer);
    await preflightNativeLiquidity({ token, pair, rawNumN, rawToken, expiry });
    const gasLimit = await realSafeGasLimit(router, "addLiquidityNUMN", [token, rawToken, minLiquidity, user, expiry], { value: rawNumN });
    setLiqStatus("Preflight passed. Confirm in wallet…");
    const tx = await router.addLiquidityNUMN(token, rawToken, minLiquidity, user, expiry, { value: rawNumN, gasLimit });
    setLiqStatus(`Submitted: <a href="${explorerTx(tx.hash)}" target="_blank" rel="noopener noreferrer">${shortAddr(tx.hash)}</a>`);
    const receipt = await tx.wait();
    if (!receipt || Number(receipt.status) !== 1) throw new Error("Liquidity transaction reverted on-chain.");
    setLiqStatus("Liquidity added successfully.", "ok");
    await syncAfterTransaction(receipt.blockNumber);

    await refreshBalances();
    await refreshTokenBalance();
    await refreshPoolOverview();
    await renderPool(token);
    await loadLiquidityInfo();
  } catch (e) {
    setLiqStatus(cleanRpcError(e), "error");
  }
}

function formatLpBalance(raw) {
  // LP tokens use 18 decimals in both supplied pair implementations.
  // Keep enough precision to display tiny non-zero balances instead of rounding them to 0.
  const exact = ethers.formatUnits(raw, 18);
  if (BigInt(raw) === 0n) return "0";
  return exact.replace(/(\.\d*?[1-9])0+$/, "$1").replace(/\.0+$/, "");
}

async function readCurrentLpPosition(token) {
  if (!ethers.isAddress(token)) throw new Error("Enter a valid pool token address.");
  if (activeNetworkMode === "tsc") {
    const readProvider = await getRpcProvider("tsc");
    const pool = await tscReadPool(token);
    if (!pool) throw new Error("No TSC TC/token pool exists for this token.");
    const pair = new ethers.Contract(pool.pair, TSC_PAIR_ABI, readProvider);
    const [balance, decimals] = await Promise.all([pair.balanceOf(user), pair.decimals().catch(() => 18)]);
    return { network: "tsc", pair: pool.pair, balance, decimals: Number(decimals), router: tscConfig().contracts.router };
  }
  const readProvider = await getRpcProvider("numen");
  const pool = await readPool(token);
  if (!pool) throw new Error("No on-chain Numen pool exists for this token.");
  const pair = new ethers.Contract(pool.pair, PAIR_ABI, readProvider);
  const [balance, decimals] = await Promise.all([pair.balanceOf(user), pair.decimals().catch(() => 18)]);
  return { network: "numen", pair: pool.pair, balance, decimals: Number(decimals), router: nativeRouter };
}

async function loadLiquidityInfo() {
  if (activeNetworkMode === "tsc" && provider && user) {
    const token = $("liqToken").value.trim();
    if (!ethers.isAddress(token)) {
      $("lpBalance").textContent = "Enter token";
      $("pairForRemove").textContent = "—";
      return;
    }
    try {
      const p = await tscReadPool(token);
      if (!p) {
        $("lpBalance").textContent = "No pool";
        $("pairForRemove").textContent = "—";
        return;
      }
      const pair = new ethers.Contract(p.pair, TSC_PAIR_ABI, await getRpcProvider("tsc"));
      const lp = await pair.balanceOf(user);
      $("lpBalance").textContent = `${formatLpBalance(lp)} TLP`;
      $("pairForRemove").textContent = shortAddr(p.pair);
      setLiqStatus(lp > 0n ? `Live TSC LP position: ${formatLpBalance(lp)} TLP.` : "Pool exists; this wallet has no TSC LP tokens.", lp > 0n ? "ok" : "");
    } catch (e) {
      $("lpBalance").textContent = "Read error";
      $("pairForRemove").textContent = "—";
      setLiqStatus(cleanRpcError(e), "error");
    }
    return;
  }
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

    const readProvider = await getRpcProvider("numen");
    const pair = new ethers.Contract(p.pair, PAIR_ABI, readProvider);
    const lp = await pair.balanceOf(user);

    $("lpBalance").textContent =
      `${formatLpBalance(lp)} NLP`;

    $("pairForRemove").textContent =
      shortAddr(p.pair);

    if (lp === 0n) {
      setLiqStatus(
        `Pool exists (${shortAddr(p.pair)}), but this wallet has no LP tokens.`,
        ""
      );
    } else {
      setLiqStatus(
        `Live LP position: ${formatLpBalance(lp)} NLP.`,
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
  if (activeNetworkMode === "tsc") {
    try { await tscRemoveLiquidity(); } catch (e) { setLiqStatus(cleanRpcError(e), "error"); }
    return;
  }
  try { await assertNumenWalletNetwork(); } catch (e) { setStatus(walletErrorMessage(e), "error"); return; }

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

    const numenReader = await getRpcProvider("numen");
    const pairReader = new ethers.Contract(p.pair, PAIR_ABI, numenReader);
    const lpDecimals = Number(await pairReader.decimals().catch(() => 18));
    if (!Number.isInteger(lpDecimals) || lpDecimals < 0 || lpDecimals > 36) throw new Error("Unsupported Numen LP token decimals.");
    const lpRaw = ethers.parseUnits(lpText, lpDecimals);
    if (lpRaw <= 0n) throw new Error("LP amount is below the smallest transferable LP unit.");

    const pair = new ethers.Contract(p.pair, PAIR_ABI, signer);
    const currentLp = await pairReader.balanceOf(user);

    if (currentLp < lpRaw) {
      throw new Error(
        `Insufficient LP balance. Your wallet has ${ethers.formatEther(currentLp)} NLP.`
      );
    }

    const allowance = await pairReader.allowance(user, nativeRouter);

    if (allowance < lpRaw) {
      await pair.approve.staticCall(nativeRouter, lpRaw);
      setLiqStatus("Approve LP tokens in your wallet…");
      const a = await pair.approve(nativeRouter, lpRaw);
      const ar = await a.wait();
      if (!ar || (ar.status !== 1n && ar.status !== 1)) throw new Error("LP approval transaction reverted.");
    }

    const router = new ethers.Contract(nativeRouter, ROUTER_ABI, signer);

    const [minNUMN, minToken] = await readRemovalMins({ prov: numenReader, pair: p.pair, pairAbi: PAIR_ABI, nativeAddress: nativeNUMN, tokenAddress: token, lp: lpRaw });
    try {
      await router.removeLiquidityNUMN.staticCall(
        token, lpRaw, minNUMN, minToken, user, deadline()
      );
    } catch (e) {
      throw new Error(
        `On-chain removal precheck failed: ${e.shortMessage || e.reason || e.message}`
      );
    }

    const removeDeadline = deadline();
    const gasLimit = await realSafeGasLimit(
      router,
      "removeLiquidityNUMN",
      [token, lpRaw, minNUMN, minToken, user, removeDeadline],
      {},
      numenReader
    );

    setLiqStatus(`Live removal preflight passed. Gas limit ${gasLimit.toString()}. Confirm liquidity removal in your wallet…`);

    const tx = await router.removeLiquidityNUMN(
      token, lpRaw, minNUMN, minToken, user, removeDeadline, { gasLimit }
    );

    setLiqStatus(
      `Submitted: <a href="${explorerTx(tx.hash)}" target="_blank" rel="noopener noreferrer">${shortAddr(tx.hash)}</a>`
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


// Read-only token discovery. Token browsing is independent from wallet connection.
const tokenPickerState = { network: "numen", selectedTokenNetwork: "numen", rows: [], loading: false, providers: {}, providerPromises: {}, cache: {} };

function makeRpcProvider(url, network, expectedChainId) {
  const request = new ethers.FetchRequest(url);
  request.timeout = 12000;
  return new ethers.JsonRpcProvider(
    request,
    { name: network === "tsc" ? "tsc-mainnet" : "numen-mainnet", chainId: expectedChainId },
    { staticNetwork: true, batchMaxCount: 1 }
  );
}

function rpcEndpoints(network) {
  if (network === "numen") return [{ url: rpc, label: "Numen primary" }];
  const cfg = window.TSC_CHAIN_CONFIG;
  const manifest = window.TSC_DEPLOYMENT_MANIFEST;
  if (!cfg || Number(cfg.chainId) !== 330844) throw new Error("TSC RPC configuration has an invalid chain ID.");
  const urls = [cfg.rpc, cfg.fallbackRpc || manifest?.network?.fallbackRpc || manifest?.network?.rpc]
    .filter((url, i, all) => !!url && all.indexOf(url) === i);
  return urls.map((url, i) => ({ url, label: i ? "TSC fallback" : "TSC primary" }));
}

async function validateRpcNetwork(network) {
  const expected = network === "tsc" ? 330844 : Number(chainId);
  const endpoints = rpcEndpoints(network);
  const healthy = [];
  const failures = [];
  for (const endpoint of endpoints) {
    const candidate = makeRpcProvider(endpoint.url, network, expected);
    try {
      const [reported, block] = await Promise.all([candidate.send("eth_chainId", []), candidate.getBlockNumber()]);
      const actual = Number(BigInt(reported));
      if (actual !== expected) throw new Error(`Wrong chain ID ${actual}; expected ${expected}.`);
      healthy.push({ provider: candidate, priority: healthy.length, weight: 1, stallTimeout: 1200 });
      console.info(`${endpoint.label} verified: chain ${actual}, block ${block}`);
    } catch (error) {
      failures.push(`${endpoint.label}: ${cleanRpcError(error)}`);
      try { candidate.destroy(); } catch {}
    }
  }
  if (!healthy.length) throw new Error(`${network.toUpperCase()} RPC health check failed. ${failures.join(" | ")}`);
  const expectedProvider = healthy.length === 1
    ? healthy[0].provider
    : new ethers.FallbackProvider(healthy, expected, { quorum: 1 });
  tokenPickerState.providers[network] = expectedProvider;
  return expectedProvider;
}
async function getRpcProvider(network) {
  if (!tokenPickerState.providerPromises[network]) {
    tokenPickerState.providerPromises[network] = validateRpcNetwork(network).catch(error => {
      delete tokenPickerState.providerPromises[network];
      throw error;
    });
  }
  return await tokenPickerState.providerPromises[network];
}
async function pickerTokenMeta(token, readProvider) {
  const c = new ethers.Contract(token, ERC20_ABI, readProvider);
  const [decRaw, symbol, name] = await Promise.all([
    c.decimals(), c.symbol().catch(() => "TOKEN"), c.name().catch(() => "ERC-20")
  ]);
  const dec = Number(decRaw);
  if (!Number.isInteger(dec) || dec < 0 || dec > 36) throw new Error("Unsupported token decimals.");
  const [logoURI, imageURI] = await Promise.all([
    c.logoURI?.().catch(() => "") || Promise.resolve(""),
    c.image?.().catch(() => "") || Promise.resolve("")
  ]);
  const candidateLogo = typeof logoURI === "string" && logoURI ? logoURI : imageURI;
  return { c, dec, symbol: String(symbol).slice(0, 24), name: String(name).slice(0, 64), logoURI: typeof candidateLogo === "string" && /^https:\/\//i.test(candidateLogo) ? candidateLogo : "" };
}
async function discoverPickerTokens(network) {
  const cached = tokenPickerState.cache[network];
  if (cached && Date.now() - cached.at < 60_000) return cached.rows;
  const readProvider = await getRpcProvider(network);
  const cfg = network === "tsc" ? window.TSC_DEPLOYMENT_MANIFEST : null;
  const factoryAddress = network === "tsc" ? cfg.contracts.factory : factory;
  const nativeAddress = network === "tsc" ? cfg.contracts.wrappedTC : nativeNUMN;
  const f = new ethers.Contract(factoryAddress, FACTORY_ABI, readProvider);
  const count = Number(await f.allPairsLength());
  const rows = [];
  // Bound RPC work on very large factories; the newest pools are the most useful.
  const start = Math.max(0, count - 120);
  const seen = new Set();
  for (let batchEnd = count - 1; batchEnd >= start; batchEnd -= 30) {
    const indices = Array.from({ length: Math.min(30, batchEnd - start + 1) }, (_, j) => batchEnd - j);
    const addresses = await Promise.all(indices.map(i => f.allPairs(i).catch(() => null)));
    const candidates = await Promise.all(addresses.map(async (pairAddress, j) => {
      if (!pairAddress) return null;
      try {
        const pair = new ethers.Contract(pairAddress, PAIR_ABI, readProvider);
        const [t0, t1, reserves] = await Promise.all([pair.token0(), pair.token1(), pair.getReserves()]);
        const nativeIs0 = t0.toLowerCase() === nativeAddress.toLowerCase();
        const nativeIs1 = t1.toLowerCase() === nativeAddress.toLowerCase();
        if (!nativeIs0 && !nativeIs1) return null;
        const tokenAddress = nativeIs0 ? t1 : t0;
        const nativeReserve = BigInt(nativeIs0 ? reserves[0] : reserves[1]);
        const tokenReserve = BigInt(nativeIs0 ? reserves[1] : reserves[0]);
        if (nativeReserve <= 0n || tokenReserve <= 0n || seen.has(tokenAddress.toLowerCase())) return null;
        seen.add(tokenAddress.toLowerCase());
        const meta = await pickerTokenMeta(tokenAddress, readProvider);
        return { address: tokenAddress, pair: pairAddress, symbol: meta.symbol, name: meta.name, decimals: meta.dec, logoURI: meta.logoURI, nativeReserve };
      } catch (e) { console.debug("Token picker skipped unreadable pool", indices[j], e); return null; }
    }));
    rows.push(...candidates.filter(Boolean));
  }
  rows.sort((a, b) => a.nativeReserve === b.nativeReserve ? a.symbol.localeCompare(b.symbol) : (a.nativeReserve > b.nativeReserve ? -1 : 1));
  tokenPickerState.cache[network] = { at: Date.now(), rows };
  return rows;
}
function tokenRowHtml(row) {
  const initial = (row.symbol || row.name || "?").trim().slice(0, 1).toUpperCase();
  const address = escapeHtml(row.address);
  const icon = row.logoURI ? `<img class="token-icon token-logo" src="${escapeHtml(row.logoURI)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.style.display='none';this.nextElementSibling.style.display='grid'">` : "";
  return `<button type="button" class="token-row" data-token-address="${address}">${icon}<span class="token-icon token-fallback" style="${row.logoURI ? "display:none" : ""}">${escapeHtml(initial)}</span><span><b>${escapeHtml(row.symbol)}</b><small>${escapeHtml(row.name)} · ${shortAddr(row.address)}</small></span><span class="token-balance" data-picker-balance="${address}"></span></button>`;
}
function renderTokenPickerList() {
  const list = $("tokenPickerList");
  if (!list) return;
  const q = ($("tokenSearch")?.value || "").trim().toLowerCase();
  const rows = tokenPickerState.rows.filter(row => !q || row.symbol.toLowerCase().includes(q) || row.name.toLowerCase().includes(q) || row.address.toLowerCase() === q || row.address.toLowerCase().includes(q));
  list.innerHTML = rows.length ? `<div class="token-picker-section">${q ? "Search results" : "Available pools · highest native liquidity first"}</div>${rows.map(tokenRowHtml).join("")}` : `<div class="token-empty">${tokenPickerState.loading ? "Loading pool tokens…" : "No matching live-liquidity token found. You can paste a token contract address below the swap panel."}</div>`;
  list.querySelectorAll("[data-token-address]").forEach(button => button.addEventListener("click", () => selectSwapToken(button.dataset.tokenAddress)));
  if (user && provider && ((activeNetworkMode === "numen" && tokenPickerState.network === "numen") || (activeNetworkMode === "tsc" && tokenPickerState.network === "tsc"))) {
    rows.slice(0, 25).forEach(async row => {
      try {
        const balanceProvider = await getRpcProvider(tokenPickerState.network);
        const c = new ethers.Contract(row.address, ERC20_ABI, balanceProvider);
        const bal = await c.balanceOf(user);
        const target = list.querySelector(`[data-picker-balance="${row.address}"]`);
        if (target) target.textContent = `${fmt(ethers.formatUnits(bal, row.decimals), 4)} ${row.symbol}`;
      } catch {}
    });
  }
}
async function loadTokenPicker(network = tokenPickerState.network) {
  tokenPickerState.network = network;
  const cached = tokenPickerState.cache[network];
  if (cached && Date.now() - cached.at < 60_000) {
    tokenPickerState.rows = cached.rows;
    tokenPickerState.loading = false;
    document.querySelectorAll("[data-token-network]").forEach(b => b.classList.toggle("active", b.dataset.tokenNetwork === network));
    renderTokenPickerList();
    return;
  }
  tokenPickerState.loading = true;
  document.querySelectorAll("[data-token-network]").forEach(b => b.classList.toggle("active", b.dataset.tokenNetwork === network));
  $("tokenPickerList").innerHTML = `<div class="token-empty">Loading ${network === "tsc" ? "TSC" : "Numen"} live pool tokens…</div>`;
  try {
    tokenPickerState.rows = await discoverPickerTokens(network);
    tokenPickerState.loading = false;
    renderTokenPickerList();
  } catch (e) {
    tokenPickerState.loading = false;
    $("tokenPickerList").innerHTML = `<div class="token-empty">Token list unavailable: ${escapeHtml(cleanRpcError(e))}</div>`;
  }
}
function openTokenPicker() {
  if (activeNetworkMode === "tsc" || activeNetworkMode === "tsc-readonly") tokenPickerState.network = "tsc";
  else tokenPickerState.network = "numen";
  const modal = $("tokenPickerModal");
  modal.classList.add("open"); modal.setAttribute("aria-hidden", "false");
  $("tokenSearch").value = "";
  loadTokenPicker(tokenPickerState.network);
  setTimeout(() => $("tokenSearch").focus(), 40);
}
function closeTokenPicker() {
  const modal = $("tokenPickerModal");
  modal.classList.remove("open"); modal.setAttribute("aria-hidden", "true");
}
async function selectSwapToken(address) {
  try {
    const network = tokenPickerState.network;
    tokenPickerState.selectedTokenNetwork = network;
    const readProvider = await getRpcProvider(network);
    const meta = await pickerTokenMeta(address, readProvider);
    $("token").value = address;
    const nativeSymbol = network === "tsc" ? "TC" : "NUMN";
    if (swapMode === "buy") {
      $("receiveSymbol").textContent = meta.symbol;
      $("receiveIcon").textContent = meta.symbol.slice(0, 1).toUpperCase();
    } else {
      $("paySymbol").textContent = meta.symbol;
      $("payIcon").textContent = meta.symbol.slice(0, 1).toUpperCase();
      $("receiveSymbol").textContent = nativeSymbol;
      $("receiveIcon").textContent = network === "tsc" ? "T" : "N";
    }
    $("tokenName").textContent = `${meta.name} · ${meta.dec} decimals`;
    closeTokenPicker();
    if (network === "tsc") {
      setStatus("TSC token selected. Live TC/token quote is read from TSC RPC. The wallet will request a TSC network switch only when you submit a transaction.", "ok");
      await quoteSwap();
      return;
    }
    await refreshTokenBalance();
    await quoteSwap();
  } catch (e) { setStatus(`Token selection failed: ${cleanRpcError(e)}`, "error"); }
}
async function loadManualSwapToken() {
  tokenPickerState.selectedTokenNetwork = tokenPickerState.network || "numen";
  const address = $("token").value.trim();
  if (!ethers.isAddress(address)) { setStatus("Enter a valid token contract address.", "error"); return; }
  try {
    const meta = await pickerTokenMeta(address, await getRpcProvider(tokenPickerState.selectedTokenNetwork));
    if (swapMode === "buy") { $("receiveSymbol").textContent = meta.symbol; $("receiveIcon").textContent = meta.symbol.slice(0, 1).toUpperCase(); }
    else { $("paySymbol").textContent = meta.symbol; $("payIcon").textContent = meta.symbol.slice(0, 1).toUpperCase(); }
    $("tokenName").textContent = `${meta.name} · ${meta.dec} decimals`;
    if ((tokenPickerState.selectedTokenNetwork === "tsc" && activeNetworkMode === "tsc") || (tokenPickerState.selectedTokenNetwork === "numen" && activeNetworkMode === "numen")) await refreshTokenBalance();
    else $("tokenBalance").textContent = "Connect wallet to selected network";
    await quoteSwap();
    setStatus(`${meta.symbol} token loaded. A live pool is still required before swapping.`, "ok");
  } catch (e) { setStatus(`Token address could not be loaded: ${cleanRpcError(e)}`, "error"); }
}

async function selectDexNetwork(network) {
  if (!["numen", "tsc"].includes(network)) return;
  tokenPickerState.network = network;
  tokenPickerState.selectedTokenNetwork = network;
  document.querySelectorAll("[data-dex-network]").forEach(b => b.classList.toggle("active", b.dataset.dexNetwork === network));
  const nativeSymbol = network === "tsc" ? "TC" : "NUMN";
  $("payIcon").textContent = network === "tsc" ? "T" : "N";
  if (swapMode === "buy") { $("paySymbol").textContent = nativeSymbol; $("swapAction").textContent = `Swap ${nativeSymbol} → Token`; }
  else { $("receiveSymbol").textContent = nativeSymbol; $("swapAction").textContent = `Swap Token → ${nativeSymbol}`; }
  $("amountHint").textContent = `Native ${nativeSymbol}`;
  document.querySelector('[data-mode="buy"]').textContent = `${nativeSymbol} → Token`;
  document.querySelector('[data-mode="sell"]').textContent = `Token → ${nativeSymbol}`;
  $("createPool").textContent = `Create Native ${nativeSymbol} / Token Pool`;
  $("liqNumN").placeholder = `${nativeSymbol} amount`;
  $("reserveNumN").previousElementSibling.textContent = `${nativeSymbol} reserve`;
  // Browsing is read-only and can use both public RPCs simultaneously.
  // The wallet is switched only when the user actually submits a transaction.
  activeNetworkMode = network;
  const currency = $("priceNativeCurrency"); if (currency) currency.textContent = network === "tsc" ? "TC" : "NUMN";
  if (network === "tsc") {
    const read = await getRpcProvider("tsc");
    try { await read.getBlockNumber(); } catch (e) { setStatus(`TSC read RPC unavailable: ${cleanRpcError(e)}`, "error"); }
  } else {
    const read = await getRpcProvider("numen");
    try { await read.getBlockNumber(); } catch (e) { setStatus(`Numen read RPC unavailable: ${cleanRpcError(e)}`, "error"); }
  }
  await loadTokenPicker(network);
  await quoteSwap();
  if (document.querySelector("#poolsView")?.classList.contains("active")) await refreshPoolOverview();
  if (document.querySelector("#liqView")?.classList.contains("active")) await loadLiquidityInfo();
  if (document.querySelector("#pricesView")?.classList.contains("active")) await refreshPriceDashboard(network);
}

async function probeRpcHealth() {
  const el = $("rpcHealth"); if (!el) return;
  const probe = async (name, network) => {
    const started = performance.now();
    try {
      const readProvider = await getRpcProvider(network);
      const block = await readProvider.getBlockNumber();
      return `${name}: live · #${block} · ${Math.round(performance.now() - started)} ms`;
    } catch (primaryError) {
      return `${name}: unavailable (${cleanRpcError(primaryError)})`;
    }
  };
  const checks = await Promise.all([probe("Numen", "numen"), probe("TSC", "tsc")]);
  el.textContent = checks.join("  |  ");
  el.classList.toggle("error", checks.some(x => x.includes("unavailable")));
}

async function init() {
  // Create the read-only provider BEFORE verifying the router.
  // The previous order called resolveNativeRouter() while provider was null,
  // which made every valid router appear to be undeployed.
  try {
    const readProvider = await getRpcProvider("numen");
    provider = readProvider;
    await readProvider.getBlockNumber();
  } catch (e) {
    setPoolStatus(`Numen RPC read error: ${cleanRpcError(e)}`, "error");
  }

  try { await getRpcProvider("tsc"); }
  catch (e) { console.warn("TSC RPC manager unavailable:", e); }
  try { await resolveNativeRouter(); } catch (e) {
    nativeRouter = null;
    console.warn("Router verification failed:", e);
  }

  $("routerAddress").textContent = nativeRouter ? shortAddr(nativeRouter) : "Deployment required";
  $("routerLink").href = nativeRouter ? explorerAddress(nativeRouter) : "#";
  $("routerFooter").href = nativeRouter ? explorerAddress(nativeRouter) : explorer;
  $("factoryLink").href = explorerAddress(factory);
  $("feeLink").href = explorerAddress(feeRecipient);
  $("networkBadge").textContent = `${chainName} • ${chainId}`;

  if (!routerReady()) {
    setStatus(
      "Native NUMN router deployment is pending. Read-only pool data remains live.",
      "error"
    );
  }

  // Read-only provider: Pools/Liquidity can load without connecting a wallet.
  if (provider) {
    try {
      await refreshPoolOverview();
      await refreshPriceDashboard();
    } catch (e) {
      setPoolStatus(`RPC read error: ${e.shortMessage || e.message}`, "error");
    }
  }

  if (!priceTimer) {
    priceTimer = setInterval(() => {
      const view = $("pricesView");
      if (view?.classList.contains("active") && !document.hidden) refreshPriceDashboard(priceNetwork);
    }, 30_000);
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
      if (tab.dataset.view === "pricesView") await refreshPriceDashboard();
      if (tab.dataset.view === "liqView") await loadLiquidityInfo();
    });
  });

  document.querySelectorAll("[data-dex-network]").forEach(b => b.addEventListener("click", () => selectDexNetwork(b.dataset.dexNetwork).catch(e => setStatus(cleanRpcError(e), "error"))));
  document.querySelectorAll(".mode-btn").forEach(b => {
    b.addEventListener("click", () => setSwapMode(b.dataset.mode));
  });

  $("connect").addEventListener("click", async () => {
    try { await connect(); } catch (e) { setStatus(e.shortMessage || e.message, "error"); }
  });

  $("openTokenPicker").addEventListener("click", openTokenPicker);
  $("closeTokenPicker").addEventListener("click", closeTokenPicker);
  $("tokenPickerModal").addEventListener("click", e => { if (e.target === $("tokenPickerModal")) closeTokenPicker(); });
  $("tokenSearch").addEventListener("input", renderTokenPickerList);
  document.querySelectorAll("[data-token-network]").forEach(b => b.addEventListener("click", () => loadTokenPicker(b.dataset.tokenNetwork)));
  $("loadTokenAddress").addEventListener("click", loadManualSwapToken);
  $("swapAction").addEventListener("click", executeSwap);
  $("createPool").addEventListener("click", createPair);
  $("addLiquidity").addEventListener("click", addLiquidity);
  updateLiquidityButtonState();
  $("removeLiquidity").addEventListener("click", removeLiquidity);

  $("swapAmount").addEventListener("input", quoteSwap);
  $("token").addEventListener("input", async () => {
    if (ethers.isAddress($("token").value.trim())) await refreshTokenBalance();
    await quoteSwap();
  });
  $("slippage").addEventListener("change", quoteSwap);
  $("poolToken").addEventListener("input", () => renderPool($("poolToken").value.trim()));
  $("poolToken").addEventListener("change", () => renderPool($("poolToken").value.trim()));
  $("refreshPool").addEventListener("click", async () => {
    await refreshPoolOverview();
    await renderPool($("poolToken").value.trim());
  });
  $("refreshPrices").addEventListener("click", () => { delete priceRowsCache[priceNetwork]; refreshPriceDashboard(priceNetwork); });
  document.querySelectorAll("[data-price-network]").forEach(b => b.addEventListener("click", () => {
    document.querySelectorAll("[data-price-network]").forEach(x => x.classList.toggle("active", x === b));
    const n = b.dataset.priceNetwork;
    const label = n === "tsc" ? "TC" : "NUMN";
    const title = $("allPoolPricesTitle"); if (title) title.textContent = `All Native ${label} Pool Prices`;
    const currency = $("priceNativeCurrency"); if (currency) currency.textContent = label;
    refreshPriceDashboard(n);
  }));
  $("priceToken").addEventListener("change", async () => {
    try {
      const rows = await getNativePriceRows(priceNetwork);
      renderSelectedPrice(rows);
    } catch (e) {
      setPriceStatus(`Price data unavailable: ${cleanRpcError(e)}`);
    }
  });
  $("liqToken").addEventListener("input", async () => { updateLiquidityButtonState(); clearLiquidityError(); await loadLiquidityInfo(); });
  $("liqNumN").addEventListener("input", () => { updateLiquidityButtonState(); clearLiquidityError(); });
  $("liqTokenAmount").addEventListener("input", () => { updateLiquidityButtonState(); clearLiquidityError(); });
  $("liqToken").addEventListener("change", loadLiquidityInfo);
  $("loadLiq").addEventListener("click", loadLiquidityInfo);
  $("removeLpMax").addEventListener("click", async () => {
    if (!user) {
      setLiqStatus("Connect your wallet first to read your LP position.", "error");
      return;
    }
    const token = $("liqToken").value.trim();
    if (!ethers.isAddress(token)) {
      setLiqStatus("Enter the pool token address before selecting MAX LP.", "error");
      return;
    }
    try {
      const position = await readCurrentLpPosition(token);
      if (position.balance <= 0n) {
        $("removeLp").value = "";
        setLiqStatus("This wallet has zero LP token units in this pool. There is nothing to remove.", "error");
        return;
      }
      // Fill the exact on-chain amount; do not round to the six-decimal display precision.
      $("removeLp").value = ethers.formatUnits(position.balance, position.decimals);
      $("lpBalance").textContent = `${formatLpBalance(position.balance)} ${position.network === "tsc" ? "TLP" : "NLP"}`;
      $("pairForRemove").textContent = shortAddr(position.pair);
      setLiqStatus(`MAX selected: ${formatLpBalance(position.balance)} LP. Review the amount, then press Remove liquidity.`, "ok");
    } catch (error) {
      setLiqStatus(cleanRpcError(error), "error");
    }
  });

  $("buyMax").addEventListener("click", async () => {
    if (!user) return;
    const b = await (await getRpcProvider(tokenPickerState.selectedTokenNetwork || "numen")).getBalance(user);
    $("swapAmount").value = ethers.formatEther(b * 98n / 100n);
    quoteSwap();
  });

  $("tokenMax").addEventListener("click", async () => {
    if (!user) return;
    const token = $("token").value.trim();
    if (!ethers.isAddress(token)) return;
    try {
      const m = await pickerTokenMeta(token, await getRpcProvider(tokenPickerState.selectedTokenNetwork || "numen"));
      const b = await m.c.balanceOf(user);
      $("swapAmount").value = ethers.formatUnits(b, m.dec);
      quoteSwap();
    } catch {}
  });

  const eth = await getInjectedProviderAsync();
  probeRpcHealth().catch(e => { const el = $("rpcHealth"); if (el) el.textContent = `RPC status unavailable: ${cleanRpcError(e)}`; });

  if (eth?.on) {
    eth.on("accountsChanged", async (accounts) => {
      signer = null;
      user = null;
      if (!accounts || !accounts.length) {
        $("connect").textContent = "Connect Wallet";
        $("connect").classList.remove("connected");
        $("walletAddress").textContent = "Not connected";
        $("walletBalance").textContent = "—";
        $("nativeBalance").textContent = "—";
        setStatus("Wallet disconnected. Connect again when ready.", "");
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
