# Numen Mainnet DEX — Deployment Notes

## Network

- Chain ID: `32026`
- RPC: `https://rpc.numen-network.org`
- Native NUMN ERC-20 interface: `0x0000000000000000000000000000000000000802`

## Factory

`0x1125b46b31122cf5b99dfeb4575022df5b0f89b8`

## Current project router configuration

Dual Native NUMN + WNUMN router:

`0x9159bd24e85f9ab149dcebd6008734ee61d40ba5`

Deployment transaction recorded in the project manifest:

`0xe149cc22981156bb2df786235b00024e503bf365691eeefb4c177691376d5aaa`

Deployment block recorded in the project manifest:

`101794`

The package preserves this address but does not claim an independent third-party verification of the deployed bytecode/source identity.

## Legacy deployments

The repository also contains historical single-native and WNUMN-router deployment records. They are not the frontend's active router configuration.

## Security

No private key or seed phrase is included.

The custom AMM/router contracts have not been independently audited. Do not treat deployment records as a security audit.
