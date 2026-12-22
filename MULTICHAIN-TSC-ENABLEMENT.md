# Multi-chain DEX enablement notes

## Network selector
- Numen Mainnet: chain ID 32026, native asset NUMN, official RPC `https://rpc.numen-network.org`.
- TSC Mainnet: chain ID 330844, native asset TC, primary RPC `https://mainnet-rpc.tscscan.com`, fallback RPC `https://330844.rpc.thirdweb.com`.
- The DEX selector changes the selected network and native asset label. If a wallet is already connected, the selector requests an explicit wallet network switch/add; it never silently signs a transaction.
- The UI probes both RPC endpoints and displays their latest readable block height.

## TSC swap integration
- Added router ABI calls for `quote`, `swapExactTCForTokens`, and `swapExactTokensForTC`, matching the bundled `TSCDEXRouter.sol` source and artifact ABI.
- Native TC/token direct-pair swaps use the TSC router's 0.05% platform fee and 0.30% AMM fee model.
- Token-to-TC swaps request ERC-20 approval when required.
- Quotes use the selected TSC RPC provider. Writes require wallet chain ID 330844, successful deployed-bytecode hash checks, router state checks, and `staticCall` preflight.
- TSC pool creation and TC/token liquidity add/remove continue through the existing TSC-native router path and the same verification gate.

## Token images and limitations
- The picker loads a token image only when the ERC-20 exposes a valid HTTPS `logoURI()` or `image()` metadata method. Otherwise it displays a symbol initial; ERC-20 does not standardize logo metadata and no unverified third-party image is fabricated.
- Token discovery remains bounded to the latest 500 factory pairs and native-coin pairs only. It is not a complete token registry or a multi-hop router.
- TSC token/token swap routing is not exposed in this UI; the current swap form is native NUMN/TC versus one ERC-20 token.

## Verification status
- `node --check frontend/app.js`: passed.
- `node scripts/check-frontend.js`: passed (73 unique IDs, 67 DOM references).
- The build container had no DNS/network access when RPC probes were attempted. Live RPC block reads, deployed contract bytecode, wallet signing, approvals, pool creation and swap receipts have NOT been verified in this environment. The page performs live RPC and contract checks when deployed/opened in a browser.
- Do not treat this source change as a smart-contract audit. Use a test wallet and small amounts after independently checking deployed contract addresses and source verification.
