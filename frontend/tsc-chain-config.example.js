// TSC Mainnet configuration used by the unified Multi-Chain DEX.
window.TSC_CHAIN_CONFIG = {
  chainName: "TSC Mainnet",
  chainId: 330844,
  rpc: "https://mainnet-rpc.tscscan.com",\n  fallbackRpc: "https://330844.rpc.thirdweb.com",
  fallbackRpc: "https://330844.rpc.thirdweb.com",
  explorer: "https://tscscan.com",
  nativeCurrency: { name: "TTcoin", symbol: "TC", decimals: 18 },
  contracts: {
    factory: "0x20bb7aD9637e31f19aBbb28E3D5a214B9B164Db1",
    wrappedTC: "0x3d072d68bAeC66f4C99646e5C14E9abcBDE2c097",
    router: "0xCbD247Aa8F060ed8c612159B6f1713Eae59ad1F4"
  },
  enabled: true,
  tradingInterface: "index.html",
  routing: "direct-pair-only",
  liquidity: "TC-token"
};
