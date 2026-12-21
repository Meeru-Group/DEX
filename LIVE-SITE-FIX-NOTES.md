# Multi-Chain DEX: four website fixes

1. Restored the original WTMR DEX logo and favicon asset.
2. Kept the website/product name as Multi-Chain DEX beside the original logo.
3. Kept the mobile header spacing and wallet-button sizing improvements.
4. Kept the two-network overview (Numen 32026 / TSC 330844) and corrected TSC
   read-only notice: no automatic wallet switching; TSC writes remain disabled
   pending independent live contract verification.

The existing Numen contract configuration and TSC contract identifiers were
not renamed. This ZIP only prepares frontend files; it does not deploy to the
live hosting server. Cross-chain swaps still require a bridge/protocol and
separate security review. No full end-to-end test or independent audit has
been performed.
