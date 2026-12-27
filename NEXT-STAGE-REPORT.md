# WTMR Universal DEX — Next Stage Report

Date: 2026-12-26

## Completed in this stage

1. Added a read-only Numen router candidate audit:
   - `scripts/audit-numen-router-candidates.js`
   - `npm run audit:numen-routers`
2. The script inspects the three conflicting router candidates by checking:
   - Numen chain ID
   - deployed runtime bytecode presence, size and keccak hash
   - `factory()`, `nativeNUMN()`, `wnumN()` and `feeRecipient()` getters when supported
3. Added a fail-closed IBVM chain-ID conflict to `UNIVERSAL-CHAIN-REGISTRY.json`.
4. Updated `UNIVERSAL-MIGRATION-AUDIT.md` with evidence and the required owner decision.
5. Added source-audit assertions so the IBVM mismatch cannot silently be enabled or the Numen router automatically selected.

## Critical IBVM finding

The uploaded project specifies IBVM Mainnet as chain ID 2107. Current published IBVM information identifies chain ID 2105 and RPC `https://rpc-mainnet.ibvm.io` as Mainnet. The 2107 identifier is listed as Testnet by an independent explorer/network index.

The project therefore records:
- `requestedChainId: 2107`
- `chainId: null` (not configured as mainnet)
- candidate mainnet chain ID: 2105
- trading disabled

The supplied WTMR contract address has not yet been verified on chain ID 2105. Do not use the 2105 candidate until the owner confirms that this is the intended network and the WTMR contract is checked there.

## Verification results

| Check | Result |
|---|---|
| `npm run check` | PASS |
| Frontend maintenance-state checks | PASS |
| TSC ABI/config static checks | PASS |
| RPC/wallet regression static checks | PASS |
| Source audit including new fail-closed checks | PASS |
| New router audit script JavaScript syntax | PASS |
| Live Numen RPC audit | NOT RUN — RPC host DNS/network unavailable in this execution environment |
| Solidity compilation | NOT RUN — Hardhat dependencies are not installed (`hardhat: not found`) |
| Mainnet fork tests | NOT RUN |
| Independent security audit | NOT DONE |

## What this stage does not claim

- No router was selected or changed.
- No contract was deployed.
- No transaction was sent.
- No liquidity or LP position was migrated.
- No Universal Factory/Router/Pair is claimed as implemented.
- No bridge is enabled.

## Next required action

Run `npm install` in a trusted development environment with network access, then run:

```bash
npm run audit:numen-routers
npm run compile
npm run check
```

Save the read-only Numen audit JSON. Resolve the IBVM 2107-versus-2105 network identity and confirm the WTMR address on the intended mainnet before proceeding to chain-specific adapter implementation.
