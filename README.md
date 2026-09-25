# Numen Mainnet DEX — REAL ONLY

This repository contains a non-custodial AMM intended for Numen Mainnet (EVM). It contains no fake balances, simulated swaps, demo transactions, or mock blockchain data. The frontend reads and writes blockchain state through the configured Numen RPC and wallet.

Network: Numen Mainnet
Chain ID: 32026
RPC: https://rpc.numen-network.org
Platform fee: 0.05% (5 BPS)
Fee recipient: 0x0db8300836bd652c361c4158a8e69167cf33571f
AMM fee: 0.30%

## Deployment
1. Copy `.env.example` to `.env`.
2. Put your deployer private key ONLY in local `.env`; never commit it.
3. Ensure the wallet has enough NUMN for Mainnet gas.
4. Run `npm install` then `npx hardhat compile`.
5. Run `npx hardhat run scripts/deploy.js --network numen`.
6. Put the real WNUMN, Factory and Router addresses printed by the deployment into `frontend/config.js`.

The deployment script refuses to deploy unless the connected network reports chain ID 32026. No contract address is invented in this package.

IMPORTANT: This is custom AMM code and has not been independently audited. Do not add meaningful funds until you have reviewed/tested/audited the contracts.
