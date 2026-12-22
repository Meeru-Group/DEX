const fs = require('fs');
const path = require('path');
const app = fs.readFileSync(path.join(__dirname, '../frontend/app.js'), 'utf8');
const artifact = JSON.parse(fs.readFileSync(path.join(__dirname, '../tsc-contracts/artifacts/TSCDEXRouter.json'), 'utf8'));
const names = ['createNativePair', 'quote', 'addLiquidityTC', 'removeLiquidityTC', 'swapExactTCForTokens', 'swapExactTokensForTC', 'swapExactTokensForTokens'];
for (const name of names) {
  const fn = artifact.abi.find(x => x.type === 'function' && x.name === name);
  if (!fn) throw new Error(`TSC router artifact is missing ${name}`);
  const expected = fn.inputs.map(x => x.type).join(',');
  const match = app.match(new RegExp('"function ' + name + '\\(([^)]*)\\)'));
  const actual = match?.[1]?.replace(/\s/g, '');
  if (actual !== expected) throw new Error(`${name} ABI mismatch: frontend=${actual || 'missing'}, artifact=${expected}`);
  console.log(`PASS ${name}: ${expected}`);
}
const cfg = fs.readFileSync(path.join(__dirname, '../frontend/tsc-chain-config.example.js'), 'utf8');
if (!cfg.includes('chainId: 330844') || !cfg.includes('https://mainnet-rpc.tscscan.com')) {
  throw new Error('TSC mainnet chain ID or primary RPC is missing from frontend config.');
}
console.log('PASS TSC chain ID and primary RPC configuration');
