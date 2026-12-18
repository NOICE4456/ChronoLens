import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const devUrl = process.env.CHRONOLENS_DEV_URL || 'http://127.0.0.1:5173/';

function runSync(scriptName) {
  const result = spawnSync(process.execPath, [path.join(root, 'scripts', scriptName)], {
    cwd: root,
    stdio: 'inherit',
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

runSync('ensure-electron.mjs');
runSync('build-electron.mjs');

function ping(url) {
  return new Promise((resolve) => {
    const req = http.get(url, { timeout: 1200 }, (res) => {
      res.resume();
      resolve((res.statusCode ?? 500) < 500);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function waitForServer(url, timeoutMs = 45000) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (await ping(url)) return true;
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  return false;
}

const alreadyRunning = await ping(devUrl);
let viteProc = null;

function stopVite() {
  if (!viteProc || viteProc.killed) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(viteProc.pid), '/T', '/F'], {
      stdio: 'ignore',
    });
  } else {
    viteProc.kill();
  }
  viteProc = null;
}

if (alreadyRunning) {
  console.log(`[desktop:dev] Reusing running Vite server at ${devUrl}`);
} else {
  console.log('[desktop:dev] Starting Vite dev server...');
  viteProc = spawn(
    process.execPath,
    [
      path.join(root, 'node_modules', 'vite', 'bin', 'vite.js'),
      '--host',
      '127.0.0.1',
      '--port',
      '5173',
    ],
    { cwd: root, stdio: 'inherit' },
  );
}

if (!(await waitForServer(devUrl))) {
  console.error('[desktop:dev] Vite dev server did not become ready in time.');
  stopVite();
  process.exit(1);
}

const electronDir = path.join(root, 'node_modules', 'electron');
const relativeBinary = fs.readFileSync(path.join(electronDir, 'path.txt'), 'utf8').trim();
const electronBinary = path.join(electronDir, 'dist', relativeBinary);

const electronProc = spawn(electronBinary, ['.'], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, CHRONOLENS_DEV_URL: devUrl },
});

electronProc.on('exit', (code) => {
  stopVite();
  process.exit(code ?? 0);
});

process.on('SIGINT', () => {
  try {
    electronProc.kill();
  } catch {
    // ignore
  }
  stopVite();
  process.exit(0);
});
