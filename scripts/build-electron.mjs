import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

await build({
  entryPoints: ['electron/main.ts', 'electron/preload.ts'],
  outdir: 'dist-electron',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node24',
  external: ['electron'],
  outExtension: { '.js': '.cjs' },
  sourcemap: false,
  minify: false,
  logLevel: 'info',
});

// 托盘图标等主进程静态资源：复制到 dist-electron/assets，供开发与打包后按 __dirname 解析
const assetsSrc = path.join('electron', 'assets');
const assetsDest = path.join('dist-electron', 'assets');
if (fs.existsSync(assetsSrc)) {
  fs.mkdirSync(assetsDest, { recursive: true });
  for (const file of fs.readdirSync(assetsSrc)) {
    const source = path.join(assetsSrc, file);
    if (fs.statSync(source).isFile()) {
      fs.copyFileSync(source, path.join(assetsDest, file));
    }
  }
  console.log(`copied assets -> ${assetsDest}`);
}
