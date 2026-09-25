#!/data/data/com.termux/files/usr/bin/bash
set -e
cd "$(dirname "$0")"
# Hardhat's normal launcher can fail on some Android/proot environments.
# If /usr/bin/node exists, use the direct CLI path as the fallback.
if [ -x /usr/bin/node ] && [ -f node_modules/hardhat/internal/cli/cli.js ]; then
  /usr/bin/node node_modules/hardhat/internal/cli/cli.js compile
else
  npx hardhat compile
fi
