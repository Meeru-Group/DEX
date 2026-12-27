// Read-only Numen router candidate audit. Never sends transactions.
const { ethers } = require("ethers");

const RPC = process.env.NUMEN_RPC || "https://rpc.numen-network.org";
const CHAIN_ID = 32026;
const EXPECTED_FACTORY = "0x1125b46b31122cf5b99DFEb4575022df5b0f89b8";
const EXPECTED_NATIVE = "0x0000000000000000000000000000000000000802";
const EXPECTED_WNUMN = "0x2c1BE029955c71E07064Fdba793609D719B218CE";
const CANDIDATES = [
  { label: "owner-configured", address: "0x9159bd24e85f9ab149dcebd6008734ee61d40ba5" },
  { label: "legacy-deployment-manifest", address: "0x2c8e3027508EFd1eb7D753E0Aa26bD952Ea3960" },
  { label: "native-numen-deployment-manifest", address: "0x6b1f4f97dca2909cac79564f7a9625c6427676db" }
];

const ABI = [
  "function factory() view returns(address)",
  "function nativeNUMN() view returns(address)",
  "function wnumN() view returns(address)",
  "function feeRecipient() view returns(address)"
];

async function readOptional(contract, method) {
  try { return await contract[method](); }
  catch (error) { return { unavailable: true, reason: String(error.shortMessage || error.message).slice(0, 180) }; }
}

async function main() {
  const provider = new ethers.JsonRpcProvider(
    RPC, { name: "numen-mainnet", chainId: CHAIN_ID },
    { staticNetwork: true, batchMaxCount: 1 }
  );
  const network = await provider.getNetwork();
  if (Number(network.chainId) !== CHAIN_ID) {
    throw new Error(`RPC chain mismatch: expected ${CHAIN_ID}, received ${network.chainId}`);
  }

  const factoryCode = await provider.getCode(EXPECTED_FACTORY);
  const wnumCode = await provider.getCode(EXPECTED_WNUMN);
  const results = [];

  for (const item of CANDIDATES) {
    const code = await provider.getCode(item.address);
    const row = {
      ...item,
      codePresent: code !== "0x",
      runtimeCodeBytes: code === "0x" ? 0 : (code.length - 2) / 2,
      runtimeCodeHash: code === "0x" ? null : ethers.keccak256(code),
      getters: null
    };
    if (code !== "0x") {
      const c = new ethers.Contract(item.address, ABI, provider);
      const [factory, nativeNUMN, wnumN, feeRecipient] = await Promise.all([
        readOptional(c, "factory"),
        readOptional(c, "nativeNUMN"),
        readOptional(c, "wnumN"),
        readOptional(c, "feeRecipient")
      ]);
      row.getters = { factory, nativeNUMN, wnumN, feeRecipient };
      row.factoryMatchesExpected = typeof factory === "string" &&
        factory.toLowerCase() === EXPECTED_FACTORY.toLowerCase();
      row.nativeMatchesExpected = typeof nativeNUMN === "string" &&
        nativeNUMN.toLowerCase() === EXPECTED_NATIVE.toLowerCase();
      row.wnumNMatchesExpected = typeof wnumN === "string" &&
        wnumN.toLowerCase() === EXPECTED_WNUMN.toLowerCase();
    }
    results.push(row);
  }

  const report = {
    auditType: "read-only",
    chainId: Number(network.chainId),
    blockNumber: await provider.getBlockNumber(),
    rpc: RPC,
    expectedFactory: EXPECTED_FACTORY,
    factoryCodePresent: factoryCode !== "0x",
    factoryCodeBytes: factoryCode === "0x" ? 0 : (factoryCode.length - 2) / 2,
    expectedWNUMN: EXPECTED_WNUMN,
    wnumNCodePresent: wnumCode !== "0x",
    wnumNCodeBytes: wnumCode === "0x" ? 0 : (wnumCode.length - 2) / 2,
    candidates: results,
    decision: "No router is selected automatically. Compare bytecode, getter linkage, deployment receipts, and pair behavior before changing frontend configuration."
  };
  console.log(JSON.stringify(report, null, 2));
}

main().catch((error) => {
  console.error("NUMEN ROUTER AUDIT FAILED:", error.stack || error.message || error);
  process.exit(1);
});
