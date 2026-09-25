# Numen Native + EVM DEX

Mainnet-only architecture for Numen Chain:
- Chain ID: 32026
- RPC: https://rpc.numen-network.org
- Native NUMN support through payable router functions
- ERC-20 token support
- 0.05% platform fee to the configured fee recipient
- 0.30% AMM fee

Important:
This is source code for a real on-chain DEX architecture. It is not deployed or audited.
Native NUMN is handled by the router and represented internally as WNUMN for AMM pools.
A pool containing native NUMN uses WNUMN + ERC-20. Users can send/receive native NUMN through the router.

Before mainnet funds are used:
1. Compile with a pinned Solidity toolchain.
2. Run unit/integration tests.
3. Audit the contracts.
4. Deploy to Numen Mainnet.
5. Verify deployed bytecode.
6. Set frontend addresses from the deployment output.

Fee recipient:
0x0db8300836bd652c361c4158a8e69167cf33571f
