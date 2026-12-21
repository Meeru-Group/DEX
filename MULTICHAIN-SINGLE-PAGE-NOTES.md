# Single-page multi-chain Numen DEX

The separate TSC DEX page is no longer linked from the main navigation.
The existing `frontend/index.html` now contains a network selector for:
- Numen Mainnet (Chain ID 32026)
- TSC Mainnet (Chain ID 330844)

Both selections stay within the same Numen DEX page. Wallet chain changes
update the existing network detection flow.

Safety boundary:
- Numen transaction functionality remains on the existing Numen contracts.
- TSC is integrated into the same page in read-only mode for now.
- TSC swap/liquidity buttons remain locked until deployed runtime bytecode,
  router `factory()`/`wtc()`/`feeRecipient()` state, and pair behavior are
  independently checked against the uploaded artifacts and live TSC RPC.
- The old `tsc.html` file may remain in the ZIP for reference, but the main
  website does not link to or require it.

This is a unified page/network-selection update, not a claim that live TSC
trading has passed production verification.
