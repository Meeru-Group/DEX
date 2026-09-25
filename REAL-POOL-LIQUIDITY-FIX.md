# Real Pool / Liquidity Fix — Current Router

This revision is real-chain only.

## Pool creation

- Pool creation uses the canonical Factory `createPair(nativeNUMN, token)` call.
- The confirmed receipt is parsed for the Factory `PairCreated` event.
- If the event is not available through the wallet provider, the frontend re-reads Factory `getPair()` after confirmation.
- No pair address is calculated, fabricated or guessed.

## Add liquidity

- The frontend checks the live Factory pair first.
- If no pair exists, it creates the real pair and waits for confirmation.
- ERC-20 allowance is checked against the current router.
- The exact liquidity call is run with `staticCall` before the wallet is asked to sign.
- A reverted precheck stops the transaction from being submitted.

## Remove liquidity

- The real pair is read from Factory state.
- The real LP balance is checked.
- LP allowance to the current router is checked.
- The exact removal call is run with `staticCall` before submission.

## Live data

Pool count, pair address, reserves, token metadata, LP supply, LP balance and quotes are all read from the live chain. No mock state is created.

## Current router

`0x9159bd24e85f9ab149dcebd6008734ee61d40ba5`

## Important contract limitation

The frontend cannot repair already deployed bytecode. If an on-chain static precheck rejects a valid intended operation, the rejection is surfaced rather than hidden. Contract-level changes require a new deployment.
