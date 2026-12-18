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
  console.log('  restored nodes:', info.counts.nodes, '| backups:', info.counts.backups);
  await page.screenshot({ path: path.join(shotDir, 'relaunch.png') });
  await app.close();
  app = null;
});

console.log('\nALL DESKTOP STEPS PASSED:', results.length);
console.log('DATA_DIR=' + dataDir);
