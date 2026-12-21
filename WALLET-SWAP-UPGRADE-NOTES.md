# Wallet connection and swap UI upgrade

## Wallet connection fixes
- Hardened EIP-6963 and injected-provider discovery.
- Added fallback selection across window.ethereum.providers.
- Improved mobile wallet-browser detection guidance.
- Rebuild BrowserProvider from the exact selected EIP-1193 provider.
- Clear stale signer/account state before reconnecting.
- Separate wallet connection success from non-critical dashboard data refresh.
- Better unsupported-chain and account approval errors.
- Account-change handling resets stale signer and balances.
- Connect button now catches and displays errors and prevents duplicate clicks.

## Swap interface polish
- Added advanced swap panel styling and responsive quote-detail presentation hooks.
- Preserved existing Numen router-based quote and swap logic.
- TSC swap remains disabled; no unsupported TSC router swap methods were invented.

## Verification
- JavaScript syntax is checked in this package.
- This does not prove wallet connection on every browser/provider or validate deployed router behavior.
- Test MetaMask and Brave Wallet on desktop and mobile; verify account approval, account change, chain change, quote, simulation, and transaction receipt before production.
