require("@nomicfoundation/hardhat-ethers");
require("dotenv").config();

module.exports = {
  solidity: {
    version: "0.8.24",
    settings: {
      optimizer: { enabled: true, runs: 200 },
      viaIR: true,
    },
  },
  paths: { sources: "./contacts" },
  networks: {
    numen: {
      url: process.env.NUMEN_RPC || "https://rpc.numen-network.org",
      chainId: 32026,
      accounts: process.env.DEPLOYER_PRIVATE_KEY ? [process.env.DEPLOYER_PRIVATE_KEY] : [],
    },
    // TSC is configured as a separate network only. Existing Numen deploy scripts
    // continue to target `numen`; TSC deployment requires explicit env credentials.
    tsc: {
      url: process.env.TSC_RPC || "https://330844.rpc.thirdweb.com",
      chainId: 330844,
      accounts: process.env.TSC_DEPLOYER_PRIVATE_KEY ? [process.env.TSC_DEPLOYER_PRIVATE_KEY] : [],
    },
  },
};
