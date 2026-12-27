// TSC Mainnet configuration used by the unified Multi-Chain DEX.
window.TSC_CHAIN_CONFIG = {
  chainName: "TSC Mainnet",
  chainId: 330844,
  rpc: "https://mainnet-rpc.tscscan.com",
  explorer: "https://tscscan.com",
  nativeCurrency: { name: "TTcoin", symbol: "TC", decimals: 18 },
  contracts: {
    factory: "0x20bb7aD9637e31f19aBbb28E3D5a214B9B164Db1",
    wrappedTC: "0x3d072d68bAeC66f4C99646e5C14E9abcBDE2c097",
    router: "0xCbD247Aa8F060ed8c612159B6f1713Eae59ad1F4"
  },
  enabled: false,
  tradingEnabled: false,
  disabledReason: "Trading is disabled until the existing TSC router/factory bytecode, ABI and direct-native settlement are independently verified. The legacy router wraps TC and is not eligible for native-only trading.",
  tradingInterface: "index.html",
  routing: "direct-pair-only",
  liquidity: "TC-token"
};
