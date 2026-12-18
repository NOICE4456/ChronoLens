import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const electronDir = path.join(root, 'node_modules', 'electron');
const pathTxt = path.join(electronDir, 'path.txt');

function binaryReady() {
  if (!fs.existsSync(pathTxt)) return false;
  const relative = fs.readFileSync(pathTxt, 'utf8').trim();
  return Boolean(relative) && fs.existsSync(path.join(electronDir, 'dist', relative));
}

if (!fs.existsSync(path.join(electronDir, 'install.js'))) {
  console.error('Electron package is not installed. Run npm install first.');
  process.exit(1);
}

if (binaryReady()) {
  console.log('Electron binary ready');
  process.exit(0);
}

console.log('Electron binary missing, downloading...');
const result = spawnSync(process.execPath, [path.join(electronDir, 'install.js')], {
  cwd: root,
  stdio: 'inherit',
  env: process.env,
});

if (result.status !== 0 || !binaryReady()) {
  console.error(
    'Electron binary download failed. If GitHub is unreachable, set ELECTRON_MIRROR (for example https://npmmirror.com/mirrors/electron/) and run npm run desktop:setup again.',
  );
  process.exit(1);
}

console.log('Electron binary ready');
