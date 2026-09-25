# Dual Native NUMN + WNUMN Router

This script is for a **new** Numen Mainnet deployment.

Network:
- RPC: `https://rpc.numen-network.org`
- Chain ID: `32026`
- Native NUMN ERC-20 precompile: `0x0000000000000000000000000000000000000802`
- Existing Factory: `0x1125b46b31122cf5b99dfeb4575022df5b0f89b8`
- WNUMN: `0x2c1BE029955c71E07064Fdba793609D719B218CE`
- Fee recipient: `0x0db8300836bd652c361c4158a8e69167cf33571f`

## Important

- No private key is included.
- Never paste a private key or seed phrase into chat.
- The deployment script creates a **new** router.
- It does not overwrite or replace the existing configured router.
- Only update `frontend/config.js` after a successful deployment and independent on-chain verification.

## Termux

```bash
cd ~/numen-dex
npm install
cp .env.example .env
nano .env
```

Set locally:

```env
NUMEN_RPC=https://rpc.numen-network.org
DEPLOYER_PRIVATE_KEY=YOUR_PRIVATE_KEY
EXISTING_FACTORY=0x1125b46b31122cF5b99DFeb4575022df5b0f89b8
WNUMN=0x2c1BE029955c71E07064Fdba793609D719B218CE
FEE_RECIPIENT=0x0db8300836bd652c361c4158a8e69167cf33571f
```

Then compile before any deployment:

```bash
npx hardhat compile
npx hardhat run scripts/deploy-native-router.js --network numen
```

After deployment, verify the transaction and constructor values on Numen Mainnet before changing the frontend router address.

## Security

The AMM/router is custom code and has not been independently audited.
