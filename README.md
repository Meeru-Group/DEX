# Numen DEX — Native NUMN / World-Class UI

A non-custodial AMM frontend and router for Numen Mainnet.

## Mainnet
- Chain ID: 32026
- RPC: https://rpc.numen-network.org
- Native NUMN ERC-20 precompile: `0x0000000000000000000000000000000000000802`
- Existing Factory: `0x1125b46b31122cF5b99DFeb4575022df5b0f89b8`
- Existing legacy Router: `0x2c8e3027508EFd1eb7D753E0Aa26bD952Ea3960`
- Fee recipient: `0x0db8300836bd652c361c4158a8e69167cf33571f`

Numen's official build documentation states that native NUMN is exposed as an ERC-20 at `0x...0802`, so this updated router uses that native interface and does **not** use WNUMN.

## Native router
`contracts/NumenNativeRouter.sol` is a new router design. It is **not yet deployed** in this package. After deployment, set its address in `frontend/config.js` as `nativeRouter`.

Deploy against the existing Factory:
```bash
npm install
npx hardhat run scripts/deploy-native-router.js --network numen
```

The deploy script refuses to run unless chain ID is 32026.

## Pool flow
1. Connect an EVM wallet to Numen Mainnet.
2. Enter a real ERC-20 contract address.
3. Create the pair.
4. Approve the ERC-20.
5. Add native NUMN + token liquidity.
6. Swap against the live on-chain reserves.

The UI does not fabricate balances, prices, swaps or pool data.

## Security
This is custom AMM/router code and is **not independently audited**. Do not use meaningful funds until the contracts have been reviewed, tested on a controlled deployment, and audited where appropriate. Always verify contract addresses and transaction calldata before signing.


## UI v2 changes
- Separate Swap, Pools and Liquidity sections.
- Fixed wallet connection handling when optional UI elements are absent.
- Fixed token->NUMN minimum-output parsing to use 18 decimals.
- Pool creation now reads the token from the pool/token inputs instead of relying on the swap input.
- Native router is never guessed; transactions remain disabled until the real deployed NumenNativeRouter address is configured.
