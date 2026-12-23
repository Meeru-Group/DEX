# Numen router audit and swap preflight patch

- No router address was replaced.
- Read-only diagnostic now compares the three router records in this repository:
  - `0x9159bd24e85f9ab149dcebd6008734ee61d40ba5` — currently configured dual native/WNUMN router.
  - `0x6b1f4f97dca2909cac79564f7a9625c6427676db` — deployment record identifies this as a native NUMN router.
  - `0x2c8e3027508EFd1eb7D753E0Aa26bD952Ea3960` — deployment record identifies this as the earlier WNUMN router.
- The app now reports each candidate's deployed bytecode length and whether its `factory()`, `nativeNUMN()`, `wnumN()`, and `feeRecipient()` getters are supported.
- The buy diagnosis now reports both `0x0802.balanceOf(wallet)` and `eth_getBalance(wallet)`, and checks them against the exact `msg.value`.
- This is a diagnostic/safety patch, not a claim that the mainnet swap has been fixed. The actual router candidate must pass live RPC state checks and the same exact swap `eth_call` before any selection.
