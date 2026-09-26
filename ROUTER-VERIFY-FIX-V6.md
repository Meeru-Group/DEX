# V6 Router Verification Fix

## Problem
The deployment transaction was mined successfully, but the workflow rejected the live router because it compared a compiler artifact runtime hash against deployed runtime bytecode.

That comparison is not a reliable deployment gate when Solidity constructor immutables and compiler metadata are involved.

## Fix
The deployment verifier now checks:
- Numen Mainnet chain ID 32026
- live contract bytecode exists
- `factory()` equals the configured DEX factory
- `nativeNUMN()` equals `0x0000000000000000000000000000000000000802`
- `wnumN()` equals the configured WNUMN contract
- `feeRecipient()` equals the configured fee recipient

A recovery address is checked before the old manifest address, preventing an unnecessary second deployment after a mined deployment was rejected by the old hash check.

The manifest still records the actual live runtime hash for informational/integrity purposes.
