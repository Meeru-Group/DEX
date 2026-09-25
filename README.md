# Numen Mainnet DEX

Real on-chain AMM DEX package for Numen Mainnet.

- Network: Numen Mainnet
- Chain ID: 32026
- RPC: https://rpc.numen-network.org
- Platform fee: 0.05% (5 BPS)
- AMM fee: 0.30% (30 BPS)
- Fee recipient: `0x0db8300836bd652c361c4158a8e69167cf33571f`

This package contains Solidity contracts and a minimal Vercel-friendly frontend.
It does not use mock balances, fake transactions, or simulated swap results.

IMPORTANT:
- Audit before production use.
- Deploy contracts first, then set the deployed addresses in `frontend/config.js`.
- Never put a private key in frontend code or commit `.env`.
