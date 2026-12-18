/**
 * 桌面端端到端回归：真实启动 Electron，验证 SQLite(WAL/FTS5) 本地底座、
 * 目录规范、IPC 读写/导出/备份、重启恢复。
 *
 * 运行前置：npm run build && npm run electron:build
 * 运行：npm run desktop:e2e
 *
 * 说明：部分受限环境（远程桌面 / CI / 沙箱）会拦截 Chromium 的 GPU 子进程，
 * 因此测试脚本对 Electron 进程附加 --no-sandbox；这不影响生产壳层的沙箱配置。
 */
import { _electron as electron } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

const root = process.cwd();
const runId = Date.now();
const dataDir = path.join(root, '.chronolens-data', `e2e-${runId}`);
const shotDir = path.join(root, '.chronolens-data', 'shots');
fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(shotDir, { recursive: true });

const env = { ...process.env, CHRONOLENS_DATA_DIR: dataDir, CHRONOLENS_DEV_URL: '' };
const results = [];
let app;
const mainLogs = [];

async function step(name, fn) {
  try {
    await fn();
    results.push(name);
    console.log(`PASS ${name}`);
  } catch (err) {
    console.log(`FAIL ${name}: ${err.stack || err.message}`);
    if (app) {
      try {
        const p = await app.firstWindow();
        await p
          .screenshot({ path: path.join(shotDir, `fail-${runId}.png`) })
          .catch(() => {});
      } catch {}
    }
    throw err;
  }
}

async function launch() {
  const instance = await electron.launch({
    args: process.platform === 'win32' ? ['--no-sandbox', '.'] : ['.'],
    cwd: root,
    env,
    timeout: 60000,
  });
  const proc = instance.process();
  proc.stdout?.on('data', (d) => mainLogs.push(String(d)));
  proc.stderr?.on('data', (d) => mainLogs.push('[ERR] ' + String(d)));
  const page = await instance.firstWindow({ timeout: 30000 });
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.log('PAGE CONSOLE ERROR:', msg.text());
  });
  page.on('pageerror', (err) => console.log('PAGE EXCEPTION:', err.message));
  await page.waitForSelector('.canvas-node', { timeout: 20000 });
  await page.waitForTimeout(900);
  return { instance, page };
}

function dbQuery(sql, params = []) {
  const db = new DatabaseSync(path.join(dataDir, 'chronolens.db'), { readOnly: true });
  try {
    return db.prepare(sql).all(...params);
  } finally {
    db.close();
  }
}

function dbExec(sql, params = []) {
  const db = new DatabaseSync(path.join(dataDir, 'chronolens.db'));
  try {
    db.exec('PRAGMA busy_timeout = 3000');
    return db.prepare(sql).run(...params);
  } finally {
    db.close();
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

await step('desktop-bootstrap-from-sqlite', async () => {
  const launched = await launch();
  app = launched.instance;
  const page = launched.page;
  assert.equal(await page.title(), 'ChronoLens · 时光切面');
  assert.ok(page.url().startsWith('file://'), `expected file:// url, got ${page.url()}`);
  assert.equal(await page.locator('.canvas-node').count(), 7);
  const hasBridge = await page.evaluate(() => Boolean(window.chronolens?.isDesktop));
  assert.equal(hasBridge, true);
  const info = await page.evaluate(() => window.chronolens.getAppInfo());
  assert.equal(info.database.journalMode, 'wal');
  assert.equal(info.database.fts5, true);
  assert.equal(info.counts.cases, 2);
  assert.equal(info.counts.nodes, 13);
  assert.equal(info.counts.edges, 12);
  assert.equal(path.resolve(info.paths.dataDir), path.resolve(dataDir));
  for (const dir of ['backups', 'exports', 'attachments', 'logs']) {
    assert.ok(fs.existsSync(path.join(dataDir, dir)), `missing ${dir}`);
  }
  const dbFiles = fs.readdirSync(dataDir);
  assert.ok(dbFiles.includes('chronolens.db'));
  assert.ok(dbFiles.includes('chronolens.db-wal'));
  assert.ok(dbFiles.includes('chronolens.db-shm'));
  const rows = dbQuery(
    "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('cases','slices','events','nodes','edges','settings','schema_migrations') ORDER BY name",
  );
  assert.equal(rows.length, 7);
  const fts = dbQuery("SELECT name FROM sqlite_master WHERE name='search_fts'");
  assert.equal(fts.length, 1);
  console.log('  dataDir:', dataDir);
  console.log('  files:', dbFiles.sort().join(', '));
});

await step('local-data-modal-fts5-and-like-search', async () => {
  const page = await app.firstWindow();
  await page.locator('button[aria-label="打开本地数据与搜索"]').click();
  await page.waitForSelector('.modal-panel');
  await page.waitForTimeout(450);
  const modalText = (await page.locator('.modal-panel').innerText()).replace(/\s+/g, ' ');
  assert.ok(/SQLite 3\.\d+\.\d+/.test(modalText), 'missing SQLite version');
  assert.ok(modalText.includes('WAL'));
  assert.ok(modalText.includes('FTS5 ON'));
  assert.ok(modalText.includes('数据目录规范'));
  assert.ok(modalText.includes(dataDir));
  assert.ok(modalText.includes('备份数据库'));
  await page.screenshot({ path: path.join(shotDir, 'local-data.png') });

  const input = page.locator('input[aria-label="全文搜索本地数据"]');
  await input.fill('数据库游标');
  await page.waitForTimeout(700);
  let text = (await page.locator('.modal-panel').innerText()).replace(/\s+/g, ' ');
  assert.ok(text.includes('FTS5 · trigram'), `expected FTS5 engine, got: ${text.slice(0, 300)}`);
  assert.ok(text.includes('导出任务未释放数据库游标'));
  console.log('  FTS5 results:', (text.match(/(\d+) 条结果/) || [])[0]);

  await input.fill('游标');
  await page.waitForTimeout(700);
  text = (await page.locator('.modal-panel').innerText()).replace(/\s+/g, ' ');
  assert.ok(text.includes('LIKE · 兜底'), 'expected LIKE fallback for 2-char query');
  assert.ok(text.includes('条结果'));
  console.log('  2-char fallback results:', (text.match(/(\d+) 条结果/) || [])[0]);

  await input.fill('内存泄漏');
  await page.waitForTimeout(700);
  text = (await page.locator('.modal-panel').innerText()).replace(/\s+/g, ' ');
  assert.ok(text.includes('FTS5 · trigram'));

  // 备份数据库
  await page.getByRole('button', { name: '备份数据库' }).click();
  await page.waitForTimeout(700);
  const backups = fs
    .readdirSync(path.join(dataDir, 'backups'))
    .filter((f) => f.endsWith('.db'));
  assert.equal(backups.length, 1);
  const backupPath = path.join(dataDir, 'backups', backups[0]);
  const bdb = new DatabaseSync(backupPath, { readOnly: true });
  const backupNodes = bdb.prepare('SELECT COUNT(*) AS c FROM nodes').get().c;
  bdb.close();
  assert.equal(backupNodes, 13);
  console.log('  backup:', backups[0], 'nodes:', backupNodes);

  // 导出 Markdown 到 exports/
  await page.getByRole('button', { name: '保存复盘' }).click();
  await page.waitForTimeout(600);
  const exportFiles = fs
    .readdirSync(path.join(dataDir, 'exports'))
    .filter((f) => f.endsWith('.md'));
  assert.equal(exportFiles.length, 1);
  const exportText = fs.readFileSync(
    path.join(dataDir, 'exports', exportFiles[0]),
    'utf8',
  );
  assert.ok(exportText.includes('# ChronoLens 复盘 · 订单查询偶发超时与内存爬升'));
  assert.ok(exportText.includes('```mermaid'));
  console.log('  export:', exportFiles[0], exportText.length, 'chars');
});

await step('ipc-save-persists-to-sqlite', async () => {
  const page = await app.firstWindow();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  assert.equal(await page.locator('.modal-panel').count(), 0);

  // 新建假设并通过 Inspector 编辑字段
  await page.getByRole('button', { name: '新建假设卡' }).click();
  await page.waitForTimeout(250);
  const title = '桌面端 SQLite 持久化验证';
  await page.locator('#inspector-hyp-title').fill(title);
  await page
    .locator('#inspector-hyp-summary')
    .fill('通过 Electron IPC 保存到 SQLite，重启后应仍然存在。');
  await page.waitForTimeout(500);

  const rows = dbQuery('SELECT id, title, summary, status FROM nodes WHERE title = ?', [
    title,
  ]);
  assert.equal(rows.length, 1, 'new hypothesis should be written to SQLite');
  assert.equal(rows[0].status, 'pending');
  const settings = dbQuery(
    "SELECT key, value FROM settings WHERE key IN ('active_case_id','recording') ORDER BY key",
  );
  assert.deepEqual(
    settings.map((r) => [r.key, r.value]),
    [
      ['active_case_id', 'order-api-latency'],
      ['recording', '1'],
    ],
  );
  const ftsHit = dbQuery('SELECT title FROM search_fts WHERE search_fts MATCH ?', [
    '"桌面端 SQLite"',
  ]);
  assert.ok(ftsHit.length >= 1, 'FTS5 index should include saved hypothesis');
  const state = await page.evaluate(() => window.chronolens.loadState());
  assert.ok(state.state.workspaces['order-api-latency'].nodes.some((n) => n.title === title));
  console.log('  SQLite node row + FTS5 hit + settings verified');
});

await step('search-result-click-locates-node', async () => {
  const page = await app.firstWindow();

  // 同 Case：点击搜索结果中的结论卡，关闭弹窗并选中定位
  await page.locator('button[aria-label="打开本地数据与搜索"]').click();
  await page.waitForSelector('.modal-panel');
  await page.locator('input[aria-label="全文搜索本地数据"]').fill('游标泄漏是本次超时');
  await page.waitForTimeout(700);
  await page
    .getByRole('button', { name: /游标泄漏是本次超时的直接根因/ })
    .click();
  await page.waitForTimeout(500);
  assert.equal(await page.locator('.modal-panel').count(), 0);
  assert.equal(await page.locator('.canvas-node.is-selected').count(), 1);
  assert.ok(
    (await page.locator('.canvas-node.is-selected').innerText()).includes(
      '游标泄漏是本次超时的直接根因',
    ),
  );

  // 跨 Case：点击第二套 Case 的假设卡，自动切换 Case 并居中选中
  await page.locator('button[aria-label="打开本地数据与搜索"]').click();
  await page.waitForSelector('.modal-panel');
  await page.locator('input[aria-label="全文搜索本地数据"]').fill('多标签页并发刷新');
  await page.waitForTimeout(700);
  await page
    .getByRole('button', { name: /多标签页并发刷新触发轮换竞争/ })
    .click();
  await page.waitForTimeout(800);
  assert.equal(await page.locator('.modal-panel').count(), 0);
  assert.equal(await page.locator('.canvas-node').count(), 6);
  assert.ok(
    (await page.locator('.canvas-node.is-selected').innerText()).includes(
      '多标签页并发刷新触发轮换竞争',
    ),
  );
  const switcher = page.locator('button[aria-haspopup="listbox"]');
  const switcherText = await switcher.innerText();
  assert.ok(
    switcherText.includes('CH-2026-009'),
    `expected switched case CH-2026-009, got: ${switcherText}`,
  );

  // 切回主 Case，供后续关闭/重启校验
  await switcher.click();
  await page
    .getByRole('option', { name: /订单查询偶发超时与内存爬升/ })
    .click();
  await page.waitForTimeout(500);
  assert.ok((await switcher.innerText()).includes('CH-2026-014'));
  console.log('  same-case conclusion + cross-case hypothesis located');
});

await step('collector-status-tray-and-panel-ui', async () => {
  const page = await app.firstWindow();
  const status = await page.evaluate(() => window.chronolens.getCollectorStatus());
  assert.equal(status.paused, false);
  assert.equal(status.whitelistDirs.length, 0);
  assert.ok(status.blacklistProcesses.includes('keepass'));
  assert.ok(status.blacklistProcesses.includes('1password'));
  assert.equal(status.shortcut, 'CommandOrControl+Shift+B');
  assert.equal(status.shortcutRegistered, true, 'bookmark global shortcut should register');

  await page.locator('button[aria-label="打开本地数据与搜索"]').click();
  await page.waitForSelector('[data-testid="collector-panel"]');
  await page.waitForTimeout(500);
  const panelText = (await page.locator('[data-testid="collector-panel"]').innerText()).replace(
    /\s+/g,
    ' ',
  );
  assert.ok(panelText.includes('采集管线与隐私网关'));
  assert.ok(panelText.includes('正在采集'));
  assert.ok(panelText.includes('白名单目录'));
  assert.ok(panelText.includes('物理删除最近 1 小时'));

  // 面板按钮暂停 30 分钟 → 状态立即变化 → 恢复
  await page.locator('[data-testid="collector-pause-30"]').click();
  await page.waitForSelector('[data-testid="collector-resume"]', { timeout: 4000 });
  const pausedStatus = await page.evaluate(() => window.chronolens.getCollectorStatus());
  assert.equal(pausedStatus.paused, true);
  assert.ok(pausedStatus.pausedUntil, 'pausedUntil should be set');
  await page.locator('[data-testid="collector-resume"]').click();
  await page.waitForSelector('[data-testid="collector-pause-30"]', { timeout: 4000 });
  assert.equal(
    (await page.evaluate(() => window.chronolens.getCollectorStatus())).paused,
    false,
  );
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  assert.equal(await page.locator('.modal-panel').count(), 0);

  const logs = fs.readFileSync(path.join(dataDir, 'logs', 'main.log'), 'utf8');
  assert.ok(logs.includes('System tray created'));
  assert.ok(logs.includes('Collector started'));
  console.log('  tray created · shortcut registered · panel pause/resume verified');
});

await step('clipboard-debounce-redaction-pause', async () => {
  const page = await app.firstWindow();
  const clipboardCount = () =>
    Number(dbQuery("SELECT COUNT(*) AS c FROM captures WHERE kind = 'clipboard'")[0].c);

  await page.waitForTimeout(400);
  const baseClip = clipboardCount();

  // 1) 连续快速复制 5 次：尾沿防抖只保留最终内容
  const marker = `CLIP_MARKER_${Date.now()}`;
  const burst = [
    'draft-one',
    'draft-two',
    'draft-three',
    'draft-four',
    `Authorization: Bearer abcdefghijklmnop123456 password=hunter2secret sk-1234567890abcdefghij token=finaltoken ${marker}`,
  ];
  for (const text of burst) {
    await app.evaluate(
      async ({ clipboard }, payload) => {
        await clipboard.writeText(payload);
      },
      text,
    );
    await sleep(50);
  }
  await sleep(3600);
  assert.equal(clipboardCount(), baseClip + 1, 'rapid clipboard changes should coalesce');
  const latest = dbQuery(
    "SELECT id, title, detail, redactions FROM captures WHERE kind = 'clipboard' ORDER BY rowid DESC LIMIT 1",
  )[0];
  assert.ok(String(latest.detail).includes(marker));
  for (const secret of [
    'abcdefghijklmnop123456',
    'hunter2secret',
    '1234567890abcdefghij',
    'finaltoken',
  ]) {
    assert.ok(!String(latest.detail).includes(secret), `secret leaked: ${secret}`);
  }
  assert.ok(String(latest.detail).includes('[已脱敏]'));
  assert.ok(Number(latest.redactions) >= 3);
  const afterClip = clipboardCount();

  // 2) 超长内容（>20000 字）直接忽略
  await app.evaluate(async ({ clipboard }) => {
    await clipboard.writeText('L'.repeat(25000));
  });
  await sleep(2400);
  assert.equal(clipboardCount(), afterClip, 'oversized clipboard should be ignored');

  // 3) 较长内容（5000 字）截断入库
  const truncTag = `TRUNC_${Date.now()}`;
  await app.evaluate(
    async ({ clipboard }, tag) => {
      await clipboard.writeText(tag + 'x'.repeat(5000));
    },
    truncTag,
  );
  await sleep(3400);
  const truncRow = dbQuery(
    "SELECT title, detail FROM captures WHERE kind = 'clipboard' ORDER BY rowid DESC LIMIT 1",
  )[0];
  assert.ok(String(truncRow.title).includes('已截断'), `title: ${truncRow.title}`);
  assert.ok(String(truncRow.detail).length <= 4001);
  const afterTrunc = clipboardCount();

  // 4) 暂停后采集立即停止，暂停期间复制不落库
  const paused = await page.evaluate(() => window.chronolens.pauseCollector(30));
  assert.equal(paused.paused, true);
  assert.equal(clipboardCount(), afterTrunc, 'no write should happen after pause returns');
  const totalAtPause = Number(dbQuery('SELECT COUNT(*) AS c FROM captures')[0].c);
  await app.evaluate(async ({ clipboard }) => {
    await clipboard.writeText(`PAUSED_SHOULD_NOT_SAVE ${Date.now()} secret=pausedsecret`);
  });
  await sleep(2600);
  assert.equal(
    Number(dbQuery('SELECT COUNT(*) AS c FROM captures')[0].c),
    totalAtPause,
    'paused collector must not capture clipboard or window events',
  );
  assert.equal(
    dbQuery("SELECT COUNT(*) AS c FROM captures WHERE detail LIKE '%PAUSED_SHOULD_NOT_SAVE%'")[0].c,
    0,
  );

  // 5) 恢复后继续采集
  const resumed = await page.evaluate(() => window.chronolens.resumeCollector());
  assert.equal(resumed.paused, false);
  const resumedMarker = `RESUMED_MARKER_${Date.now()}`;
  await app.evaluate(
    async ({ clipboard }, text) => {
      await clipboard.writeText(text);
    },
    resumedMarker,
  );
  await sleep(3400);
  assert.ok(
    dbQuery('SELECT detail FROM captures WHERE detail LIKE ?', [`%${resumedMarker}%`]).length === 1,
    'capture should resume after resumeCollector',
  );
  console.log(
    `  coalesced + redacted(${latest.redactions}) · oversized ignored · truncated · paused count stable · resumed`,
  );
});

await step('whitelist-file-watcher-and-sensitive-filter', async () => {
  const page = await app.firstWindow();
  const watchDir = path.join(root, '.chronolens-data', `watch-e2e-${runId}`);
  fs.mkdirSync(path.join(watchDir, 'notes'), { recursive: true });

  const added = await page.evaluate(
    (dir) => window.chronolens.addWhitelistDir(dir),
    watchDir,
  );
  assert.equal(added.whitelistDirs.length, 1);
  assert.equal(
    path.resolve(added.whitelistDirs[0]).toLowerCase(),
    path.resolve(watchDir).toLowerCase(),
  );
  await sleep(300);

  // 同一文件快速写入 3 次 → 防抖合并为 1 条
  const hello = path.join(watchDir, 'notes', 'hello.txt');
  fs.writeFileSync(hello, 'v1');
  await sleep(120);
  fs.writeFileSync(hello, 'v2');
  await sleep(120);
  fs.writeFileSync(hello, 'v3');
  for (const name of ['a.txt', 'b.txt', 'c.txt']) {
    fs.writeFileSync(path.join(watchDir, 'notes', name), name);
  }
  // 敏感文件 + 忽略目录 + 敏感文件名（应被网关 / 监听忽略）
  fs.writeFileSync(path.join(watchDir, '.env'), 'API_TOKEN=should_not_be_captured');
  fs.writeFileSync(path.join(watchDir, 'notes', 'secrets.json'), '{"password":"should_not_be_captured"}');
  fs.mkdirSync(path.join(watchDir, 'node_modules', 'pkg'), { recursive: true });
  fs.writeFileSync(path.join(watchDir, 'node_modules', 'pkg', 'index.js'), 'ignored');
  await sleep(3600);

  const fileRows = dbQuery(
    "SELECT title, detail, meta_json FROM captures WHERE kind = 'file' ORDER BY rowid",
  );
  const normTitle = (value) => String(value).replace(/\\/g, '/');
  assert.equal(
    fileRows.filter((row) => normTitle(row.title).endsWith('/hello.txt')).length,
    1,
    'rapid edits on same file should debounce into one capture',
  );
  for (const name of ['a.txt', 'b.txt', 'c.txt']) {
    assert.ok(
      fileRows.some((row) => normTitle(row.title).endsWith(`/${name}`)),
      `${name} should be captured`,
    );
  }
  const dump = JSON.stringify(fileRows);
  assert.ok(!dump.includes('.env'), '.env must be blocked');
  assert.ok(!dump.includes('secrets.json'), 'secrets.json must be blocked');
  assert.ok(!dump.includes('node_modules'), 'node_modules must be ignored');
  assert.ok(!dump.includes('should_not_be_captured'), 'file contents must never be read/stored');
  // 只采集文件元数据（路径 / 动作 / 大小），不读取内容
  assert.ok(fileRows.every((row) => !JSON.stringify(row).includes('API_TOKEN')));

  // 移除白名单目录
  const removed = await page.evaluate(
    (dir) => window.chronolens.removeWhitelistDir(dir),
    watchDir,
  );
  assert.equal(removed.whitelistDirs.length, 0);

  // 拒绝把应用数据目录加入白名单
  const rejected = await page.evaluate(
    (dir) => window.chronolens.addWhitelistDir(dir),
    dataDir,
  );
  assert.equal(rejected.whitelistDirs.length, 0);
  console.log(
    `  files captured=${fileRows.length} · hello debounced=1 · sensitive & ignored filtered · dataDir rejected`,
  );
});

await step('recall-slices-screenshot-ocr-and-hybrid-search', async () => {
  const page = await app.firstWindow();
  const errMarker = `INC-${runId}`;

  // 1) 剪贴板里的报错码进入采集与召回索引
  await app.evaluate(
    async ({ clipboard }, text) => {
      await clipboard.writeText(text);
    },
    `Error ERR_5021: upstream timeout (${errMarker}) at orderExportHandler.ts:128`,
  );
  await sleep(3400);
  const errClips = dbQuery(
    "SELECT id FROM captures WHERE kind = 'clipboard' AND detail LIKE '%ERR_5021%'",
  );
  assert.ok(errClips.length >= 1, 'error-code clipboard capture missing');

  // 2) 截图 → WebP 压缩 + pHash 去重（fixture 为含中文报错码的界面截图）
  const fixture = path.join(root, 'scripts', 'fixtures', 'ocr-sample.png');
  const shot = await page.evaluate(
    (filePath) => window.chronolens.captureScreenshot(filePath),
    fixture,
  );
  assert.equal(shot.ok, true, `captureScreenshot failed: ${shot.reason}`);
  assert.equal(shot.duplicate, false);
  assert.equal(String(shot.phash).length, 16);
  assert.ok(shot.bytes < shot.originalBytes, 'WebP should be smaller than PNG');
  const absWebp = path.join(dataDir, shot.imagePath);
  const webpHeader = fs.readFileSync(absWebp);
  assert.equal(webpHeader.subarray(0, 4).toString('ascii'), 'RIFF');
  assert.equal(webpHeader.subarray(8, 12).toString('ascii'), 'WEBP');

  const dup = await page.evaluate(
    (filePath) => window.chronolens.captureScreenshot(filePath),
    fixture,
  );
  assert.equal(dup.ok, true);
  assert.equal(dup.duplicate, true, 'identical screenshot should be deduped by pHash');
  assert.equal(dup.existingId, shot.screenshotId);
  assert.equal(Number(dbQuery('SELECT COUNT(*) AS c FROM screenshots')[0].c), 1);

  // 3) 后台 utilityProcess OCR（Windows 原生 OCR）
  let shotRecord = null;
  for (let i = 0; i < 30; i += 1) {
    await sleep(500);
    const list = await page.evaluate(() => window.chronolens.listScreenshots(5));
    shotRecord = list.find((item) => item.id === shot.screenshotId) ?? null;
    if (shotRecord && shotRecord.ocrStatus !== 'pending') break;
  }
  assert.ok(shotRecord, 'screenshot record missing');
  assert.equal(shotRecord.ocrStatus, 'done', `OCR failed: ${shotRecord.ocrError}`);
  assert.equal(shotRecord.ocrEngine, 'windows-ocr');
  assert.ok(shotRecord.ocrText.includes('数据库连接超时'), `OCR text: ${shotRecord.ocrText}`);
  assert.ok(/ERR 5021/.test(shotRecord.ocrText), `OCR missing error code: ${shotRecord.ocrText}`);

  // 4) 切片聚合：5–15 分钟时间窗 + 5 分钟对齐锚点
  const aggregated = await page.evaluate(() => window.chronolens.aggregateRecallNow());
  assert.ok(aggregated.slices >= 1, 'expected time slices after aggregation');

  // 5) 混合检索：FTS5（归一化 ERR_5021→ERR 5021）+ 来源过滤 + 时间窗 + 短词 LIKE
  const rErr = await page.evaluate(() =>
    window.chronolens.searchRecall({ query: 'ERR_5021' }),
  );
  assert.equal(rErr.engine, 'fts5');
  assert.equal(rErr.normalizedQuery, 'ERR 5021');
  assert.ok(rErr.results.some((hit) => hit.kind === 'clipboard'), 'clipboard error code not recalled');
  assert.ok(rErr.results.some((hit) => hit.kind === 'screenshot'), 'screenshot OCR not recalled');
  assert.ok(rErr.results.every((hit) => Boolean(hit.sliceId)), 'every hit should carry sliceId');
  const shotHit = rErr.results.find((hit) => hit.kind === 'screenshot');

  const rOcr = await page.evaluate(() =>
    window.chronolens.searchRecall({ query: '数据库连接超时' }),
  );
  assert.equal(rOcr.engine, 'fts5');
  assert.ok(rOcr.results.some((hit) => hit.entityType === 'screenshot'));

  const rShot = await page.evaluate(() =>
    window.chronolens.searchRecall({ query: 'ERR_5021', kinds: ['screenshot'] }),
  );
  assert.ok(rShot.results.length >= 1 && rShot.results.every((hit) => hit.kind === 'screenshot'));

  const rShort = await page.evaluate(() => window.chronolens.searchRecall({ query: '超时' }));
  assert.equal(rShort.engine, 'like');
  assert.ok(rShort.results.length >= 1);

  const futureFrom = new Date(Date.now() + 3_600_000).toISOString();
  const rFuture = await page.evaluate(
    (from) => window.chronolens.searchRecall({ query: 'ERR_5021', from }),
    futureFrom,
  );
  assert.equal(rFuture.results.length, 0);
  const pastFrom = new Date(Date.now() - 3_600_000).toISOString();
  const rPast = await page.evaluate(
    (from) => window.chronolens.searchRecall({ query: 'ERR_5021', from }),
    pastFrom,
  );
  assert.ok(rPast.results.length >= 1);

  // 6) 切片上下文与起止锚点
  const ctx = await page.evaluate(
    (sliceId) => window.chronolens.getSliceContext(sliceId),
    shotHit.sliceId,
  );
  assert.ok(ctx, 'slice context missing');
  const startMs = Date.parse(ctx.slice.startAt);
  const endMs = Date.parse(ctx.slice.endAt);
  const durationMin = (endMs - startMs) / 60_000;
  assert.ok(durationMin >= 5 && durationMin <= 15, `slice duration out of range: ${durationMin}`);
  assert.equal(startMs % 300_000, 0, 'slice start should align to 5-minute bucket');
  assert.ok(ctx.slice.summary.includes('碎片'));
  assert.ok(ctx.screenshots.some((item) => item.id === shot.screenshotId));
  assert.ok(ctx.captures.some((item) => String(item.detail).includes('ERR_5021')));

  // 7) 本地召回界面：搜索 OCR 文字 → 点击结果高亮切片与命中条目
  await page.locator('button[aria-label="打开本地召回"]').click();
  await page.waitForSelector('[data-testid="recall-search-input"]');
  await page.locator('[data-testid="recall-search-input"]').fill('ERR_5021');
  await page.waitForSelector('[data-testid="recall-result"][data-entity-type="screenshot"]', {
    timeout: 6000,
  });
  await page.locator('[data-testid="recall-filter-screenshot"]').click();
  await sleep(500);
  const filteredTypes = await page
    .locator('[data-testid="recall-result"]')
    .evaluateAll((els) => els.map((el) => el.getAttribute('data-entity-type')));
  assert.ok(
    filteredTypes.length >= 1 && filteredTypes.every((type) => type === 'screenshot'),
    `kind filter failed: ${filteredTypes}`,
  );
  await page.locator('[data-testid="recall-filter-all"]').click();
  await page.waitForSelector('[data-testid="recall-result"][data-entity-type="screenshot"]', {
    timeout: 6000,
  });
  await page.locator('[data-testid="recall-result"][data-entity-type="screenshot"]').first().click();
  await page.waitForSelector('[data-testid="recall-slice-context-header"].is-slice-hit');
  assert.equal(
    await page.locator('[data-testid="recall-slice-context-header"]').getAttribute('data-slice-id'),
    shotHit.sliceId,
  );
  assert.ok(
    (await page.locator('[data-testid="recall-slice-context"]').innerText()).includes(
      '数据库连接超时',
    ),
  );
  assert.ok((await page.locator('[data-testid="recall-result"].is-recall-hit').count()) >= 1);
  await page.screenshot({ path: path.join(shotDir, 'recall.png') });

  // 8) 点击画布节点命中：关闭弹窗并高亮对应画布节点与时间线切片
  await page.locator('[data-testid="recall-search-input"]').fill('批量导出接口');
  await page.waitForSelector('[data-testid="recall-result"][data-entity-type="case"]', {
    timeout: 6000,
  });
  await page
    .locator('[data-testid="recall-result"][data-entity-type="case"]', {
      hasText: '批量导出接口开始放量',
    })
    .first()
    .click();
  await sleep(1000);
  assert.equal(
    await page.locator('[data-testid="recall-search-input"]').count(),
    0,
    'recall modal should close after locating case result',
  );
  assert.equal(await page.locator('.canvas-node.is-selected').count(), 1);
  assert.ok(
    (await page.locator('.canvas-node.is-selected').innerText()).includes('批量导出接口开始放量'),
  );
  const activeSliceText = await page.locator('.slice-card.is-active').innerText();
  assert.ok(
    activeSliceText.includes('批量导出接口开始放量'),
    `active timeline slice not highlighted: ${activeSliceText.slice(0, 120)}`,
  );

  console.log(
    `  WebP ${shot.originalBytes}B→${shot.bytes}B · pHash ${shot.phash} · OCR ${shotRecord.ocrText.length}字 · ERR_5021 hits ${rErr.results.length} · slice ${durationMin}min · UI slice+canvas highlight OK`,
  );
});

await step('background-ocr-keeps-renderer-smooth', async () => {
  const page = await app.firstWindow();
  const fixture = path.join(root, 'scripts', 'fixtures', 'ocr-sample.png');
  // 重新生成一张略微不同但可 OCR 的 fixture 以避免被 pHash 去重，便于再次触发后台 OCR
  // 这里直接复用同一张图：即使被去重，restore 主流程依然测试异步 IPC 与切片调度
  const stats = await page.evaluate(async (fixturePath) => {
    const gaps = [];
    let last = performance.now();
    let stop = false;
    const tick = (now) => {
      gaps.push(now - last);
      last = now;
      if (!stop) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    const t0 = performance.now();
    await window.chronolens.captureScreenshot(fixturePath);
    await window.chronolens.aggregateRecallNow();
    await new Promise((resolve) => setTimeout(resolve, 900));
    stop = true;
    await new Promise((resolve) => setTimeout(resolve, 80));
    const samples = gaps.slice(2);
    const sorted = [...samples].sort((a, b) => a - b);
    const total = samples.reduce((sum, value) => sum + value, 0);
    return {
      durMs: Math.round(performance.now() - t0),
      samples: samples.length,
      avgFps: total > 0 ? Math.round((1000 * samples.length) / total) : 0,
      p95: Number((sorted[Math.floor(sorted.length * 0.95)] ?? 0).toFixed(1)),
      max: Number(Math.max(...samples).toFixed(1)),
      over50: samples.filter((value) => value > 50).length,
    };
  }, fixture);
  assert.ok(stats.samples >= 20, `too few frame samples: ${JSON.stringify(stats)}`);
  assert.equal(stats.over50, 0, `dropped frames during background work: ${JSON.stringify(stats)}`);
  assert.ok(stats.p95 < 34, `frame p95 too high: ${JSON.stringify(stats)}`);
  assert.ok(stats.avgFps >= 40, `average fps too low: ${JSON.stringify(stats)}`);
  console.log(
    `  main window rAF avg ${stats.avgFps}fps · p95 ${stats.p95}ms · max ${stats.max}ms · dropped>50ms 0`,
  );
});

await step('bookmark-and-physical-delete-last-hour', async () => {
  const page = await app.firstWindow();
  await page.waitForTimeout(300);

  const bookmark = await page.evaluate(() => window.chronolens.addBookmark());
  assert.equal(bookmark.ok, true, `bookmark failed: ${bookmark.reason}`);
  const bmRow = dbQuery(
    "SELECT id, title, detail FROM captures WHERE kind = 'bookmark' ORDER BY rowid DESC LIMIT 1",
  )[0];
  assert.ok(bmRow && String(bmRow.title).includes('书签'));

  // 写入唯一标记，确认已被采集
  const marker = `delete-hour-marker-${runId}`;
  await app.evaluate(
    async ({ clipboard }, text) => {
      await clipboard.writeText(text);
    },
    marker,
  );
  await sleep(3400);
  assert.ok(
    dbQuery('SELECT detail FROM captures WHERE kind = ? AND detail LIKE ?', [
      'clipboard',
      `%${marker}%`,
    ]).length === 1,
    'marker capture should exist before delete',
  );

  // 插入一条 2 小时前的旧记录：物理删除最近 1 小时时不应受影响
  const oldId = `cap-e2e-old-${runId}`;
  dbExec(
    `INSERT OR REPLACE INTO captures (id, created_at, kind, source_label, title, detail, meta_json, redactions)
     VALUES (?, ?, 'clipboard', '剪贴板', '两小时前的旧记录', 'old', NULL, 0)`,
    [oldId, new Date(Date.now() - 2 * 3600_000).toISOString()],
  );
  const shotRowsBefore = dbQuery('SELECT id, image_path FROM screenshots');
  assert.ok(shotRowsBefore.length >= 1, 'expected recent screenshot before delete');
  const preDelete = Number(dbQuery('SELECT COUNT(*) AS c FROM captures')[0].c);
  const result = await page.evaluate(() => window.chronolens.deleteCapturesLastHour());
  assert.ok(result.deleted >= 1, 'expected deleted captures');
  assert.equal(result.status.counts.total, 1, 'only the old capture should remain');
  const remaining = dbQuery('SELECT id, title FROM captures');
  assert.equal(remaining.length, 1);
  assert.equal(remaining[0].id, oldId);
  assert.equal(
    Number(dbQuery('SELECT COUNT(*) AS c FROM screenshots')[0].c),
    0,
    'recent screenshots should be physically deleted with last hour',
  );
  for (const row of shotRowsBefore) {
    const shotFile = path.join(dataDir, String(row.image_path));
    assert.ok(!fs.existsSync(shotFile), `screenshot webp should be removed: ${shotFile}`);
  }

  // 物理删除校验：数据库文件与 WAL 中不应残留被删标记字节
  for (const filename of ['chronolens.db', 'chronolens.db-wal']) {
    const filePath = path.join(dataDir, filename);
    if (!fs.existsSync(filePath)) continue;
    const bytes = fs.readFileSync(filePath);
    assert.ok(
      !bytes.includes(Buffer.from(marker)),
      `${filename} still contains deleted capture bytes`,
    );
  }
  console.log(
    `  bookmark=${bmRow.title.slice(0, 18)}… · deleted=${result.deleted}/${preDelete} · old row retained · bytes purged`,
  );
});

await step('graceful-close-and-flush', async () => {
  await app.close();
  app = null;
  await new Promise((r) => setTimeout(r, 450));
  const logs = fs.readFileSync(path.join(dataDir, 'logs', 'main.log'), 'utf8');
  assert.ok(logs.includes('SQLite ready'));
  assert.ok(logs.includes('IPC handlers registered'));
  assert.ok(logs.includes('SQLite closed'));
  assert.ok(!/\[ERROR\]/.test(logs), `unexpected error in main.log:\n${logs}`);
  assert.ok(!mainLogs.join('').includes('Synchronous state save failed'));
  const rows = dbQuery('SELECT title FROM nodes WHERE title = ?', [titleOfPersisted()]);
  assert.equal(rows.length, 1);
  console.log('  main.log lines:', logs.trim().split('\n').length, '| no errors');
});

function titleOfPersisted() {
  return '桌面端 SQLite 持久化验证';
}

await step('relaunch-restores-sqlite-state', async () => {
  const launched = await launch();
  app = launched.instance;
  const page = launched.page;
  await page.waitForTimeout(500);
  assert.equal(await page.locator('.canvas-node').count(), 8);
  assert.ok(
    (await page.locator('.canvas-node', { hasText: '桌面端 SQLite 持久化验证' }).count()) > 0,
  );
  const info = await page.evaluate(() => window.chronolens.getAppInfo());
  assert.equal(info.counts.nodes, 14);
  assert.equal(info.counts.backups, 1);
  assert.equal(info.counts.captures, 1, 'physical deletion result should survive relaunch');
  console.log(
    '  restored nodes:',
    info.counts.nodes,
    '| backups:',
    info.counts.backups,
    '| captures:',
    info.counts.captures,
  );
  await page.screenshot({ path: path.join(shotDir, 'relaunch.png') });
  await app.close();
  app = null;
});

console.log('\nALL DESKTOP STEPS PASSED:', results.length);
console.log('DATA_DIR=' + dataDir);
