import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

await build({
  entryPoints: {
    main: 'electron/main.ts',
    preload: 'electron/preload.ts',
  },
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

// 媒体 worker 独立构建：@jsquash/webp 的 Emscripten 代码在模块初始化时会用 import.meta.url
// 拼 WASM 路径；CJS 产物没有 import.meta，注入 file:// 垫片避免 "Invalid URL"（实际通过 wasmBinary 加载）。
await build({
  entryPoints: {
    'media-worker': 'electron/workers/mediaWorker.ts',
  },
  outdir: 'dist-electron',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node24',
  external: ['electron'],
  define: { 'import.meta.url': '__chronolensWorkerUrl' },
  banner: {
    js: 'const __chronolensWorkerUrl = require("node:url").pathToFileURL(__filename).href;',
  },
  outExtension: { '.js': '.cjs' },
  sourcemap: false,
  minify: false,
  logLevel: 'info',
});

// 托盘图标等主进程静态资源：复制到 dist-electron/assets，供开发与打包后按 __dirname 解析
const assetsSrc = path.join('electron', 'assets');
const assetsDest = path.join('dist-electron', 'assets');
fs.mkdirSync(assetsDest, { recursive: true });
if (fs.existsSync(assetsSrc)) {
  for (const file of fs.readdirSync(assetsSrc)) {
    const source = path.join(assetsSrc, file);
    if (fs.statSync(source).isFile()) {
      fs.copyFileSync(source, path.join(assetsDest, file));
    }
  }
}

// WebP 编码器 WASM：供 utilityProcess 媒体工作进程在后台加载
const webpCodecDir = path.join('node_modules', '@jsquash', 'webp', 'codec', 'enc');
for (const file of ['webp_enc_simd.wasm', 'webp_enc.wasm']) {
  const source = path.join(webpCodecDir, file);
  if (fs.existsSync(source)) {
    fs.copyFileSync(source, path.join(assetsDest, file));
  }
}
console.log(`copied assets -> ${assetsDest}`);
