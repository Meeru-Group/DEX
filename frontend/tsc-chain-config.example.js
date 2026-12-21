// TSC Mainnet deployment metadata supplied by the project owner.
// Kept separate from config.js: the current Numen app uses a different router ABI.
window.TSC_CHAIN_CONFIG = {
  chainName: "TSC Mainnet",
  chainId: 330844,
  rpc: "https://330844.rpc.thirdweb.com",
  explorer: "https://tscscan.com",
  nativeCurrency: { name: "TTCoin", symbol: "TC", decimals: 18 },
  feeRecipient: "0x24378e46726744246C12e1a8B003Af97C1393Cb",
  contracts: {
    factory: "0x20bb7aD9637e31f19aBbb28E3D5a214B9B164Db1",
    wrappedTC: "0x3d072d68bAeC66f4C99646e5C14E9abcBDE2c097",
    router: "0xCbD247Aa8F060ed8c612159B6f1713Eae59ad1F4"
  },
  // Do not enable until the TSC router ABI and on-chain state are verified.
  enabled: false
};
