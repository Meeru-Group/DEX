const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'frontend/index.html'), 'utf8');
const app = fs.readFileSync(path.join(root, 'frontend/app.js'), 'utf8');
const configText = fs.readFileSync(path.join(root, 'frontend/config.js'), 'utf8');
const config = {};
vm.runInNewContext(configText.replace('window.DEX_CONFIG', 'DEX_CONFIG'), config);
const maintenanceMode = /<title>WTMR DEX — Under Maintenance<\/title>/i.test(html);
const ids = [...html.matchAll(/\bid=["']([^"']+)["']/g)].map(m => m[1]);
const duplicates = ids.filter((id, i) => ids.indexOf(id) !== i);
const referenced = [...app.matchAll(/\$\(["']([^"']+)["']\)/g)].map(m => m[1]);
const missing = maintenanceMode ? [] : [...new Set(referenced.filter(id => !ids.includes(id)))];
const errors = [];
try { new vm.Script(app, { filename: 'frontend/app.js' }); } catch (e) { errors.push(`JavaScript syntax: ${e.message}`); }
if (duplicates.length) errors.push(`Duplicate HTML IDs: ${[...new Set(duplicates)].join(', ')}`);
if (missing.length) errors.push(`Missing DOM IDs: ${missing.join(', ')}`);
if (!config.DEX_CONFIG || config.DEX_CONFIG.chainId !== 32026) errors.push('Numen chain config must remain chainId 32026');
for (const key of ['factory', 'nativeRouter', 'wnumN', 'nativeNUMN']) {
  if (!/^0x[0-9a-fA-F]{40}$/.test(config.DEX_CONFIG?.[key] || '')) errors.push(`Invalid/missing Numen address: ${key}`);
}
if (!fs.existsSync(path.join(root, 'frontend/assets/wtmr-dex-logo.png'))) errors.push('Missing frontend logo asset');
if (errors.length) {
  console.error('Frontend checks FAILED');
  errors.forEach(e => console.error(` - ${e}`));
  process.exit(1);
}
console.log(`Frontend checks PASS — ${maintenanceMode ? 'maintenance landing page (trading UI intentionally disabled)' : `${ids.length} unique IDs, ${new Set(referenced).size} DOM references`}, Numen chain ${config.DEX_CONFIG.chainId}.`);
console.log('Note: static checks do not replace wallet, RPC, contract, security, or end-to-end testing.');
