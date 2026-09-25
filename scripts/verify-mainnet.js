const { ethers } = require("ethers");

const RPC = process.env.NUMEN_RPC || "https://rpc.numen-network.org";
const CHAIN_ID = 32026;

const FACTORY = "0x1125b46b31122cf5b99dfeb4575022df5b0f89b8";
const NATIVE_NUMN = "0x0000000000000000000000000000000000000802";
const WNUMN = "0x2c1be029955c71e07064fdba793609d719b218ce";
const ROUTER = "0x9159bd24e85f9ab149dcebd6008734ee61d40ba5";
const FEE = "0x0db8300836bd652c361c4158a8e69167cf33571f";

const ROUTER_ABI = [
  "function factory() view returns(address)",
  "function nativeNUMN() view returns(address)",
  "function wnumN() view returns(address)",
  "function feeRecipient() view returns(address)"
];

async function main() {
  const provider = new ethers.JsonRpcProvider(
    RPC,
    { name: "numen-mainnet", chainId: CHAIN_ID },
    { staticNetwork: true, batchMaxCount: 1 }
  );

  const network = await provider.getNetwork();
  if (Number(network.chainId) !== CHAIN_ID) {
    throw new Error(`Wrong chain: ${network.chainId}`);
  }

  const [factoryCode, routerCode, wnumCode] = await Promise.all([
    provider.getCode(FACTORY),
    provider.getCode(ROUTER),
    provider.getCode(WNUMN)
  ]);

  if (factoryCode === "0x") throw new Error("Factory has no code");
  if (routerCode === "0x") throw new Error("Router has no code");
  if (wnumCode === "0x") throw new Error("WNUMN has no code");

  const nativeDecimals = await new ethers.Contract(
    NATIVE_NUMN,
    ["function decimals() view returns(uint8)"],
    provider
  ).decimals();

  if (Number(nativeDecimals) !== 18) {
    throw new Error(`Native NUMN decimals mismatch: ${nativeDecimals}`);
  }

  const router = new ethers.Contract(ROUTER, ROUTER_ABI, provider);
  const [factory, nativeNUMN, wnumN, feeRecipient] = await Promise.all([
    router.factory(),
    router.nativeNUMN(),
    router.wnumN(),
    router.feeRecipient()
  ]);

  const checks = [
    ["factory", factory, FACTORY],
    ["nativeNUMN", nativeNUMN, NATIVE_NUMN],
    ["wnumN", wnumN, WNUMN],
    ["feeRecipient", feeRecipient, FEE]
  ];

  for (const [name, actual, expected] of checks) {
    if (actual.toLowerCase() !== expected.toLowerCase()) {
      throw new Error(`${name} mismatch: ${actual} != ${expected}`);
    }
  }

  console.log("MAINNET VERIFICATION PASSED");
  console.log("Chain ID:", CHAIN_ID);
  console.log("Factory:", FACTORY);
  console.log("Router:", ROUTER);
  console.log("Native NUMN:", NATIVE_NUMN);
  console.log("WNUMN:", WNUMN);
  console.log("Fee recipient:", FEE);
  console.log("Router code bytes:", (routerCode.length - 2) / 2);
}

main().catch((error) => {
  console.error("MAINNET VERIFICATION FAILED");
  console.error(error.stack || error.message || error);
  process.exit(1);
});
