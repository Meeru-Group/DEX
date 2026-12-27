# Architecture

## Current state

The project consists of (1) a maintenance-only frontend entry page, (2) retained legacy Numen AMM contracts and frontend implementation, (3) a separate legacy TSC contract set, and (4) a new read-only-first universal SDK. There are no deployed `WTMRUniversalFactory`, `WTMRUniversalRouter`, `WTMRUniversalPair`, chain registry or adapter registry contracts in this source.

## Chain isolation

Each chain has independent RPC identity, native asset semantics, factory/router deployment, token metadata and transaction adapter. A single JavaScript SDK may normalize interfaces, but it cannot make one deployed contract address or one native settlement mechanism operate on multiple independent chains.

## Native asset boundary

- Numen: existing source treats `0x...0802` as an ERC-20-compatible native-token precompile. That behavior must be proven on Numen itself. It is not generic EVM behavior.
- TSC: the existing legacy router deposits TC into `WrappedTC`; that violates the requested direct-native design. It remains disabled.
- IBVM: native transfer semantics and DEX deployments are unknown. It remains disabled.

Do not deploy a conventional ERC-20 pair and claim it supports native coins. A native implementation needs explicit payable entry points, native balance accounting, safe settlement, reserve reconciliation and chain-specific tests.

## Future modular design (not implemented/deployed)

When chain semantics are verified, implement a separately deployed adapter per chain behind a common SDK interface. The factory, router and pair are chain-local. The registry is configuration, not a cross-chain contract. Bridge messaging is a separate trust boundary and must not be conflated with swap routing.
