# Deploy Native NUMN Router — Numen Mainnet

This package is prepared for a REAL Numen Mainnet deployment.

Network:
- RPC: https://rpc.numen-network.org
- Chain ID: 32026
- Native NUMN ERC-20 precompile: 0x0000000000000000000000000000000000000802
- Existing Factory: 0x1125b46b31122cF5b99DFeb4575022df5b0f89b8
- Fee recipient: 0x0db8300836bd652c361c4158a8e69167cf33571f

IMPORTANT:
- No private key is included.
- Do not paste a private key or seed phrase into chat.
- The router address must come from the actual Mainnet deployment transaction.
- The deploy script refuses networks other than chain ID 32026.

## Termux deployment

```bash
termux-setup-storage
cp -r ~/storage/downloads/DEX-main ~/numen-dex
cd ~/numen-dex
npm install
cp .env.example .env
nano .env
```

Set only this in `.env` (locally on your device):

```env
NUMEN_RPC=https://rpc.numen-network.org
DEPLOYER_PRIVATE_KEY=YOUR_PRIVATE_KEY
EXISTING_FACTORY=0x1125b46b31122cF5b99DFeb4575022df5b0f89b8
FEE_RECIPIENT=0x0db8300836bd652c361c4158a8e69167cf33571f
```

Then:

```bash
npx hardhat compile
npx hardhat run scripts/deploy-native-router.js --network numen
```

The command prints:
- deployer address
- NUMN balance
- deployed `NumenNativeRouter` address
- deployment transaction hash

After the transaction is confirmed, copy the printed router address into:

`frontend/config.js`

```js
nativeRouter: "THE_REAL_DEPLOYED_ROUTER_ADDRESS"
```

Do not put a guessed address there.

## Why this package was fixed

The Solidity sources are in `contacts/`, while Hardhat normally expects `contracts/`.
`hardhat.config.js` now explicitly sets:

```js
paths: { sources: "./contacts" }
```

The package also includes the `deploy-native` npm script.

## Security

The AMM/router is custom code and has not been independently audited. Test with small controlled amounts before production use.
