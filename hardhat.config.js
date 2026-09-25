require("@nomicfoundation/hardhat-toolbox");
require("dotenv").config();

module.exports = {
  solidity: "0.8.24",
  paths: {
    sources: "./contacts",
  },
  networks: {
    numen: {
      url: process.env.NUMEN_RPC || "https://rpc.numen-network.org",
      chainId: 32026,
      accounts: process.env.DEPLOYER_PRIVATE_KEY
        ? [process.env.DEPLOYER_PRIVATE_KEY]
        : [],
    },
  },
};
