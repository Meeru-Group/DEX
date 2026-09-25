# Numen World-Class 3D DEX

Mainnet-focused DEX UI + AMM contracts for Numen.

## Network
- Numen Mainnet
- Chain ID: 32026
- RPC: https://rpc.numen-network.org

## Fees
- Platform fee: 0.05% (5 BPS)
- AMM fee: 0.30% (30 BPS)
- Fee recipient: `0x0db8300836bd652c361c4158a8e69167cf33571f`

## Frontend
The frontend is a responsive glass/3D-style Web3 UI with:
- Swap
- Pools
- Add Liquidity
- Remove Liquidity
- Wallet connection
- Native NUMN support
- ERC-20 token support
- Live pool/reserve reads
- Quotes from the on-chain router
- Slippage controls
- Transaction links/status
- No fake balances or simulated transactions

## Contracts
- WNUMN.sol
- DEXPair.sol
- DEXFactory.sol
- DEXRouter.sol

IMPORTANT: This is not an audited protocol and is not deployed by this package. Test and audit before using real funds. After deployment, put the actual WNUMN, Factory and Router addresses into `frontend/config.js`.
