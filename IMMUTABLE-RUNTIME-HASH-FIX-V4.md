# V4 deployment verification fix

The previous deployment transaction was mined successfully, but the deployment script compared the live runtime bytecode hash with `artifact.deployedBytecode` directly.

`NumenNativeRouter` contains Solidity `immutable` constructor variables. Solidity patches those values into the deployed runtime bytecode, so the raw artifact hash and live bytecode hash are expected to differ.

V4 fixes this by normalizing all `artifact.immutableReferences` ranges to zero before calculating the build hash. The live router is normalized the same way before comparison.

The workflow also supplies the router address from the previous successful transaction as a recovery candidate. It is accepted only if the live code and all constructor values pass verification. Otherwise a fresh deployment is performed.
