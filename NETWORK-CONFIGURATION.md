# Network Configuration

All addresses below are retained from the supplied project/user configuration. Their presence in a file does not independently prove deployment or compatibility.

## Numen Mainnet

- Chain ID: `32026`
- RPC: `https://rpc.numen-network.org`
- Native: `NUMN`; configured precompile/interface: `0x0000000000000000000000000000000000000802`
- WTMR: `0xA1795B3C6f74866C7Def1Df390F9E2e403DCA2e9`
- Router: `0x9159bd24e85f9ab149dcebd6008734ee61d40ba5`
- Factory: `0x1125b46b31122cf5b99DFEb4575022df5b0f89b8`
- Legacy WNUMN: `0x2c1BE029955c71E07064Fdba793609D719B218CE`
- Fee recipient: `0x0dB8300836bd652c361C4158A8e69167Cf33571F`
- Status: trading disabled. Runtime bytecode/getters/native settlement behavior have not been independently verified in this build.
- **Unresolved router conflict:** the owner-configured router `0x9159...40ba5` differs from `DEPLOYMENT-MAINNET.json` (`0x2c8e...3960`) and `DEPLOYMENT-NATIVE-NUMN.json` (`0x6b1f...76db`). `DEPLOYMENT-NATIVE-WNUMN-ROUTER.json` has no router address. No candidate is selected automatically.

## TSC Mainnet

- Chain ID: `330844`
- RPC: `https://mainnet-rpc.tscscan.com`
- Native: `TC`
- WTMR: `0x21a5A2c8CBd83a6e68b4B14da81DBf6C80dbd57a`
- Factory: `0x20bb7aD9637e31f19aBbb28E3D5a214B9B164Db1`
- Router: `0xCbD247Aa8F060ed8c612159B6f1713Eae59ad1F4`
- Legacy wrapped native: `0x3d072d68bAeC66f4C99646e5C14E9abcBDE2c097`
- Status: trading disabled. Existing router source wraps TC; it is not used for native-only trading. The TSC deployment manifest records bytecode hashes and deployment transactions, but this build did not independently query the live RPC.

## IBVM Mainnet

- Requested chain ID: `2107` (preserved; not silently changed)
- WTMR: `0xD9146Aa70d36708E8a42bed356937C4190cB93E4`
- RPC, native asset, factory and router: not configured/verified
- Status: blocked. A candidate chain ID `2105` appeared in previous research, but this project does not adopt it without explicit owner confirmation and authoritative verification.

## Expansion

Base, HYVE and AERE are future candidates only. They are not configured or enabled in this release.
