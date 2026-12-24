# WTMR DEX Maintenance Release

## Changes
- Replaced `frontend/index.html` with a standalone maintenance page.
- Added `frontend/maintenance.html` as a reusable copy of the page.
- The public entry page no longer loads ethers.js, wallet providers, DEX app JavaScript, token pickers, swap controls, liquidity controls, or transaction handlers.
- Added `noindex,nofollow` metadata to discourage search indexing of the temporary maintenance page.
- Added clear notice that old DEX links should not be used to submit transactions during maintenance.
- Kept the existing Solidity contracts, deployment manifests, frontend application source, and other project files in the archive for the Universal DEX migration work.

## Important
- This is a source-package change. The live website is NOT placed into maintenance until this package is deployed to the hosting provider.
- This page does not withdraw liquidity, burn LP tokens, move assets, or perform any wallet transaction.
- Team pool recovery must be handled separately through a verified pair/router and wallet-signed removal transaction. Do not infer that a pool was emptied because the website is under maintenance.
