# TSC Mainnet deployment details

Transcribed from the deployment screenshot supplied by the project owner.

## Network

- Name: TSC Mainnet
- Chain ID: `330844`
- RPC: `https://330844.rpc.thirdweb.com`
- Explorer: `https://tscscan.com`
- Native currency: TTCoin (`TC`), 18 decimals
- Deployer: `0x24378e46726744246C12e1a8B003Af97C1393Cb`
- Fee recipient: `0x24378e46726744246C12e1a8B003Af97C1393Cb`

## Contracts

- TSCDEXFactory: `0x20bb7aD9637e31f19aBbb28E3D5a214B9B164Db1`
- WrappedTC: `0x3d072d68bAeC66f4C99646e5C14E9abcBDE2c097`
- TSCDEXRouter: `0xCbD247Aa8F060ed8c612159B6f1713Eae59ad1F4`

## Integration safety

The existing frontend configuration and DEX logic are Numen Mainnet-specific.
The TSC chain details are stored separately; no Numen values were overwritten.
TSC trading is marked disabled until the deployed router ABI and its state
methods are checked against the frontend's assumptions, and contract code /
factory / WrappedTC relationships are independently verified. A network
switch alone is not sufficient to make swap and liquidity operations safe.
