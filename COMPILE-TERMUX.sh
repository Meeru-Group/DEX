#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail
cd "$(dirname "$0")"

if [ ! -f package.json ]; then
  echo "ERROR: package.json not found. Run this script from the extracted DEX project."
  exit 1
fi

if [ ! -d node_modules ]; then
  echo "ERROR: node_modules is missing. Run: npm install"
  exit 1
fi

if [ ! -f node_modules/hardhat/internal/cli/cli.js ]; then
  echo "ERROR: Hardhat is not installed. Run: npm install"
  exit 1
fi

echo "Compiling the exact Solidity source in contacts/ ..."
if [ -x /usr/bin/node ]; then
  /usr/bin/node node_modules/hardhat/internal/cli/cli.js compile
else
  npx hardhat compile
fi

echo "Solidity compilation completed successfully."
