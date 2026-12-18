/**
 * 切片引擎 / 召回索引 / pHash / 文本归一化 单元自测（无需 Electron）。
 * 运行：npm run recall:test
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { build } from 'esbuild';

const root = process.cwd();
const outDir = path.join(root, '.chronolens-data');
fs.mkdirSync(outDir, { recursive: true });
const tag = `${process.pid}-${Date.now()}`;
const outDirBuild = path.join(outDir, `recall-unit-build-${tag}`);
fs.mkdirSync(outDirBuild, { recursive: true });
const tempDataRoot = path.join(outDir, `recall-unit-data-${tag}`);

async function bundle(entry, outfile) {
  await build({
    entryPoints: [entry],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node24',
    logLevel: 'silent',
  });
}

const require = createRequire(import.meta.url);
let passed = 0;
async function check(name, fn) {
  await fn();
  passed += 1;
  console.log(`PASS ${name}`);
}

try {
  const textMod = path.join(outDirBuild, 'text.cjs');
  const phashMod = path.join(outDirBuild, 'phash.cjs');
  const dbMod = path.join(outDirBuild, 'db.cjs');
  const sliceMod = path.join(outDirBuild, 'slice.cjs');
  await bundle('electron/recall/text.ts', textMod);
  await bundle('electron/recall/phash.ts', phashMod);
  await bundle('electron/db.ts', dbMod);
  await bundle('electron/recall/sliceEngine.ts', sliceMod);
  const text = require(textMod);
  const { computePHash } = require(phashMod);
  const { LocalDatabase } = require(dbMod);
  const { SliceEngine } = require(sliceMod);

  await check('text-normalization-for-ocr-and-error-codes', () => {
    const indexed = text.normalizeIndexText('错 误 码 ERR_5021 数 据 库 连 接 超 时');
    if (indexed !== '错误码 ERR 5021 数据库连接超时') {
      throw new Error(`unexpected indexed text: ${indexed}`);
    }
    if (text.normalizeQueryText('ERR_5021') !== 'ERR 5021') {
      throw new Error('query normalization failed');
    }
    if (text.normalizeQueryText('数据库连接超时') !== '数据库连接超时') {
      throw new Error('CJK query normalization failed');
    }
    const ocr = text.normalizeOcrText('错 误 码 ERR 5021\n数 据 库 连 接 超 时');
    if (ocr !== '错误码 ERR 5021\n数据库连接超时') {
      throw new Error(`ocr normalization failed: ${ocr}`);
    }
  });

  await check('phash-similarity-and-stability', () => {
    const makeImage = (fn) => {
      const width = 64;
      const height = 64;
      const data = new Uint8ClampedArray(width * height * 4);
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          const v = fn(x, y);
          const i = (y * width + x) * 4;
          data[i] = v;
          data[i + 1] = v;
          data[i + 2] = v;
          data[i + 3] = 255;
        }
      }
      return { width, height, data };
    };
    const patternA = (x, y) =>
      128 + 40 * Math.sin(x / 5) + 30 * Math.cos(y / 7) + 20 * Math.sin((x + y) / 3.3);
    const hashA = computePHash(makeImage(patternA));
    const hashA2 = computePHash(makeImage((x, y) => patternA(x, y) + 5));
    const hashB = computePHash(
      makeImage((x, y) => 128 + 45 * Math.cos((x * 0.9 - y * 0.5) / 2.4) + 25 * Math.sin(y / 3.1)),
    );
    if (!/^[0-9a-f]{16}$/.test(hashA)) throw new Error(`bad phash format: ${hashA}`);
    const hamming = (l, r) => {
      let d = 0;
      for (let i = 0; i < 16; i += 1) {
        let x = parseInt(l[i], 16) ^ parseInt(r[i], 16);
        while (x) {
          d += x & 1;
          x >>= 1;
        }
      }
      return d;
    };
    const distSame = hamming(hashA, hashA2);
    const distDiff = hamming(hashA, hashB);
    if (distSame > 2) throw new Error(`near-identical images too far: ${distSame}`);
    if (distDiff < 8) throw new Error(`different images too close: ${distDiff}`);
    if (hashA !== computePHash(makeImage(patternA))) throw new Error('phash not deterministic');
  });

  await check('slice-engine-time-window-similarity-and-recall', async () => {
    const logger = { info() {}, warn() {}, error() {} };
    const dataDir = path.join(tempDataRoot, 'data');
    fs.mkdirSync(path.join(dataDir, 'backups'), { recursive: true });
    const paths = {
      dataDir,
      dbPath: path.join(dataDir, 'chronolens.db'),
      backupsDir: path.join(dataDir, 'backups'),
      exportsDir: path.join(dataDir, 'exports'),
      attachmentsDir: path.join(dataDir, 'attachments'),
      logsDir: path.join(dataDir, 'logs'),
      logPath: path.join(dataDir, 'logs', 'main.log'),
    };
    const db = new LocalDatabase(paths, logger);
    const engine = new SliceEngine(db, logger);
    const base = Math.floor(Date.now() / 300000) * 300000 - 45 * 60_000;
    const iso = (offsetMin) => new Date(base + offsetMin * 60_000).toISOString();
    const rec = (id, kind, offsetMin, title, detail, meta) => ({
      id,
      createdAt: iso(offsetMin),
      kind,
      sourceLabel: kind,
      title,
      detail,
      meta,
      redactions: 0,
    });

    db.insertCaptures([
      rec('c-win1', 'window', 1, 'ChronoLens 编辑器', 'code · PID 1', { process: 'code', pid: 1 }),
      rec('c-clip1', 'clipboard', 2, '剪贴板文本 · 28 字', 'Error ERR_5021 超时 timeout', {
        length: 28,
        truncated: false,
        process: 'code',
      }),
      rec('c-file1', 'file', 6, 'src/order.ts', '内容改动 · 10 B', {
        path: 'D:/proj/order-api/src/order.ts',
        root: 'D:/proj/order-api',
        size: 10,
        eventType: 'change',
      }),
      rec('c-file2', 'file', 7, 'src/export.ts', '内容改动 · 12 B', {
        path: 'D:/proj/order-api/src/export.ts',
        root: 'D:/proj/order-api',
        size: 12,
        eventType: 'change',
      }),
      rec('c-file3', 'file', 8, 'src/other.ts', '内容改动 · 8 B', {
        path: 'D:/proj/other-app/src/other.ts',
        root: 'D:/proj/other-app',
        size: 8,
        eventType: 'change',
      }),
      rec('c-win2', 'window', 16, 'ChronoLens 另一个窗口', 'code · PID 1', { process: 'code', pid: 1 }),
      rec('c-win3', 'window', 22, 'ChronoLens 另一个窗口 B', 'code · PID 1', { process: 'code', pid: 1 }),
      rec('c-win4', 'window', 31, '浏览器', 'chrome · PID 2', { process: 'chrome', pid: 2 }),
    ]);

    const outcome = await engine.aggregatePending();
    if (outcome.processed !== 8) throw new Error(`processed mismatch: ${outcome.processed}`);
    const slices = db.listTimeSlices({ limit: 20 });
    if (slices.length !== 5) {
      throw new Error(
        `expected 5 slices, got ${slices.length}: ${slices.map((s) => s.title).join(' | ')}`,
      );
    }
    for (const slice of slices) {
      const startMs = Date.parse(slice.startAt);
      const endMs = Date.parse(slice.endAt);
      const durationMin = (endMs - startMs) / 60_000;
      if (startMs % 300_000 !== 0) throw new Error(`start not 5-min aligned: ${slice.startAt}`);
      if (durationMin < 5 || durationMin > 15) {
        throw new Error(`slice duration out of 5-15min: ${durationMin}`);
      }
      if (slice.captureCount < 1 || !slice.title || !slice.summary) {
        throw new Error('slice missing fields');
      }
    }

    const sliceOf = (entityId) =>
      db.listTimeSlices({ limit: 20 }).find((slice) => {
        const ctx = db.getSliceContext(slice.id);
        return (
          ctx.captures.some((capture) => capture.id === entityId) ||
          ctx.screenshots.some((screenshotItem) => screenshotItem.id === entityId)
        );
      });
    const sWin1 = sliceOf('c-win1');
    const sClip = sliceOf('c-clip1');
    if (!sWin1 || !sClip || sWin1.id !== sClip.id) {
      throw new Error('same-process window + clipboard should share one slice');
    }
    const sFile1 = sliceOf('c-file1');
    const sFile2 = sliceOf('c-file2');
    const sFile3 = sliceOf('c-file3');
    if (!sFile1 || !sFile2 || sFile1.id !== sFile2.id) {
      throw new Error('same-project file events should share one slice');
    }
    if (!sFile3 || sFile1.id === sFile3.id) {
      throw new Error('different projects must not share a slice');
    }
    const sWin2 = sliceOf('c-win2');
    const sWin3 = sliceOf('c-win3');
    if (!sWin2 || !sWin3 || sWin2.id !== sWin3.id) {
      throw new Error('same-process windows within 15min should merge');
    }
    const win2Duration =
      (Date.parse(sWin2.endAt) - Date.parse(sWin2.startAt)) / 60_000;
    if (win2Duration !== 10) throw new Error(`expected 10min merged slice, got ${win2Duration}`);
    const sWin4 = sliceOf('c-win4');
    if (!sWin4 || sWin4.id === sWin2.id) throw new Error('event beyond 15min window must start new slice');

    // 混合召回：FTS5 归一化（ERR_5021 ↔ ERR 5021）、切片上下文、来源过滤、短词 LIKE、时间窗
    const errRes = db.searchRecall({ query: 'ERR_5021' });
    if (errRes.engine !== 'fts5') throw new Error(`expected fts5, got ${errRes.engine}`);
    const clipHit = errRes.results.find((hit) => hit.entityId === 'c-clip1');
    if (!clipHit || clipHit.sliceId !== sWin1.id) {
      throw new Error('error code recall should resolve slice context');
    }
    const allowedKinds = ['clipboard', 'file', 'window', 'bookmark', 'slice'];
    if (errRes.results.some((hit) => !allowedKinds.includes(hit.kind))) {
      throw new Error(`unexpected kinds in recall results: ${errRes.results.map((h) => h.kind)}`);
    }
    const noneShot = db.searchRecall({ query: 'ERR_5021', kinds: ['screenshot'] });
    if (noneShot.results.length !== 0) throw new Error('kind filter should exclude captures/slices');
    const shortRes = db.searchRecall({ query: '超时' });
    if (shortRes.engine !== 'like' || shortRes.results.length === 0) {
      throw new Error('2-char query should fall back to LIKE and hit');
    }
    const futureFrom = new Date(Date.now() + 3_600_000).toISOString();
    if (db.searchRecall({ query: 'ERR_5021', from: futureFrom }).results.length !== 0) {
      throw new Error('future time window should return nothing');
    }
    const pastFrom = new Date(Date.now() - 24 * 3_600_000).toISOString();
    if (db.searchRecall({ query: 'ERR_5021', from: pastFrom }).results.length === 0) {
      throw new Error('past time window should include hits');
    }

    // 截图：pHash 去重、OCR 文本归一化检索、切片归属
    const phash = computePHash({
      width: 4,
      height: 4,
      data: new Uint8ClampedArray(64).fill(120),
    });
    const screenshot = {
      id: 'shot-1',
      createdAt: iso(3),
      sliceId: null,
      originalName: 'screen.png',
      imagePath: 'screenshots/shot-1.webp',
      width: 100,
      height: 50,
      bytes: 1200,
      originalBytes: 4000,
      phash,
      ocrText: '',
      ocrStatus: 'pending',
      ocrEngine: '',
      ocrError: null,
    };
    db.insertScreenshot(screenshot, { process: 'code' });
    db.updateScreenshotOcr(
      'shot-1',
      'done',
      '错 误 码 ERR 5021 数据库连接超时',
      'windows-ocr',
      null,
    );
    const outcome2 = await engine.aggregatePending();
    if (outcome2.processed !== 1) throw new Error('screenshot should be aggregated once');
    const sShot = sliceOf('shot-1');
    if (!sShot) throw new Error('screenshot should be assigned to a slice');
    const byOcr = db.searchRecall({ query: '数据库连接超时' });
    if (!byOcr.results.some((hit) => hit.entityType === 'screenshot' && hit.entityId === 'shot-1')) {
      throw new Error('OCR Chinese text recall failed');
    }
    const byErrShot = db.searchRecall({ query: 'ERR_5021', kinds: ['screenshot'] });
    if (!byErrShot.results.some((hit) => hit.entityId === 'shot-1')) {
      throw new Error('OCR error-code recall with screenshot filter failed');
    }
    const bySlice = db.searchRecall({ query: 'ERR_5021', kinds: ['slice'] });
    if (bySlice.results.length < 1) throw new Error('slice recall failed');
    if (!db.findDuplicateScreenshot(phash, 6)) throw new Error('phash duplicate not detected');
    if (db.findDuplicateScreenshot('0000000000000000', 0)) {
      throw new Error('unrelated phash flagged as duplicate');
    }

    // 物理删除最近 1 小时：captures / screenshots / time_slices / recall_fts 一并清理
    const report = db.deleteCapturesSince(new Date(Date.now() - 3_600_000).toISOString());
    if (report.deletedCaptures !== 8 || report.deletedScreenshots !== 1) {
      throw new Error(`delete report unexpected: ${JSON.stringify(report)}`);
    }
    if (db.countCaptures() !== 0 || db.listScreenshots(10).length !== 0 || db.countTimeSlices() !== 0) {
      throw new Error('delete should purge captures, screenshots and slices');
    }
    if (db.searchRecall({ query: 'ERR_5021' }).results.length !== 0) {
      throw new Error('recall_fts should be purged after delete');
    }
    db.close();
  });

  console.log(`\nALL RECALL UNIT CHECKS PASSED: ${passed}`);
} finally {
  for (const dir of [outDirBuild, tempDataRoot]) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // ignore cleanup errors
    }
  }
}
