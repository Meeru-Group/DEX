# V6 Price Dashboard

The DEX now includes a dedicated **Prices** section.

Prices are derived from live Native NUMN pool reserves:
`NUMN reserve / token reserve`, adjusted for token decimals.

The dashboard:
- discovers Native NUMN pools from the live Factory
- displays every discovered pool's current implied price
- shows a selectable price chart
- stores up to 120 live snapshots per token in browser local storage
- refreshes the live pool data every 30 seconds while the Prices tab is open
- never invents USD prices or synthetic market data

External market data is not treated as authoritative for NUMN. CoinGecko currently marks NUMN as preview-only, so the DEX uses its own on-chain pool price.
