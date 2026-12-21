# TSC DEX V2 frontend integration

## How to use
- Open the existing Numen site as before; the Numen configuration and app transaction code remain separate.
- Use the new `frontend/tsc.html` page for TSC Mainnet swap, pool creation and liquidity operations.
- The Numen header includes an `Open TSC DEX` link.
- Connect an EIP-1193 wallet and switch/add TSC Mainnet (Chain ID 330844).

## TSC deployment settings
- RPC: `https://mainnet-rpc.tscscan.com`
- Fallback RPC: `https://330844.rpc.thirdweb.com`
- Explorer: `https://tscscan.com`
- Native coin: TC, 18 decimals
- Factory: `0x20bb7aD9637e31f19aBbb28E3D5a214B9B164Db1`
- WrappedTC: `0x3d072d68bAeC66f4C99646e5C14E9abcBDE2c097`
- Router: `0xCbD247Aa8F060ed8c612159B6f1713Eae59ad1F4`

## Implemented TSC frontend operations
- Wallet connect and TSC network add/switch.
- Contract code presence check through configured RPC and Router state checks (`factory`, `wtc`, `feeRecipient`).
- Direct pair quote and swap: TC/token, token/TC, token/token.
- Pair creation: TC/token and token/token.
- Add liquidity: TC/token and token/token.
- Remove liquidity: TC/token and token/token, with LP-token approval.
- Uses the supplied TSC ABI signatures, including the platform fee and AMM fee behavior encoded in the contracts.

## Deliberate scope limits and safety
- Routing is direct-pair only; there is no multi-hop path finder.
- Add liquidity requires an existing pair; create it in the Pool tab first.
- Swap minimum output currently uses a fixed 0.5% slippage buffer; the interface does not yet expose a configurable slippage control.
- No fee-on-transfer token support is claimed.
- The frontend performs RPC code-presence and Router constructor-state checks, but this is not a cryptographic comparison of deployed runtime bytecode to local artifacts and is not a security audit.
- Test with small amounts and independently verify contracts, fees, token addresses and explorer transactions before production use.
- Numen `frontend/config.js` and its transaction implementation are not modified.
