/**
 * 采集隐私网关纯逻辑自测（无需 Electron）：
 * 覆盖黑名单、敏感文件拦截、正则脱敏、环形缓冲、去重/限流、暂停与批量落库。
 *
 * 运行：npm run collector:test
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { build } from 'esbuild';

const root = process.cwd();
const outDir = path.join(root, '.chronolens-data');
fs.mkdirSync(outDir, { recursive: true });
const tag = `${process.pid}-${Date.now()}`;
const outPrivacy = path.join(outDir, `unit-privacy-${tag}.cjs`);
const outRing = path.join(outDir, `unit-ring-${tag}.cjs`);
const outGateway = path.join(outDir, `unit-gateway-${tag}.cjs`);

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

function check(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS ${name}`);
}

try {
  await bundle('electron/collector/privacy.ts', outPrivacy);
  await bundle('electron/collector/ringBuffer.ts', outRing);
  await bundle('electron/collector/gateway.ts', outGateway);
  const privacy = require(outPrivacy);
  const { RingBuffer } = require(outRing);
  const { PrivacyGateway } = require(outGateway);

  check('blacklist-password-managers-and-incognito', () => {
    const { isProcessBlacklisted, isWindowBlocked, isSensitiveFilePath } = privacy;
    for (const proc of [
      'KeePassXC.exe',
      '1Password.exe',
      'Bitwarden.exe',
      'C:\\Program Files\\KeePass\\KeePass.exe',
      'LastPass',
      'keepassxc',
    ]) {
      if (!isProcessBlacklisted(proc)) throw new Error(`expected blocked: ${proc}`);
    }
    if (isProcessBlacklisted('chrome.exe')) throw new Error('chrome should not be blocked');
    if (!isProcessBlacklisted('MyVault.exe', ['myvault'])) {
      throw new Error('custom process blacklist failed');
    }
    if (!isProcessBlacklisted('ContosoVault', ['ContosoVault'])) {
      throw new Error('custom process blacklist (no ext) failed');
    }
    const blockedTitles = [
      { process: 'chrome', title: '新建无痕窗口 - Google Chrome' },
      { process: 'msedge', title: 'InPrivate - Microsoft Edge' },
      { process: 'firefox', title: 'Private Browsing' },
      { process: 'safari', title: '无痕浏览' },
    ];
    for (const snapshot of blockedTitles) {
      if (!isWindowBlocked(snapshot)) throw new Error(`expected blocked window: ${snapshot.title}`);
    }
    if (isWindowBlocked({ process: 'chrome', title: 'ChronoLens 项目讨论' })) {
      throw new Error('normal window flagged as blocked');
    }
    for (const file of ['D:/proj/.env', 'D:/proj/.env.local', 'C:/Users/me/credentials.json', 'D:/keys/id_rsa', 'D:/cert/server.pem', 'D:/app/secrets.yaml']) {
      if (!isSensitiveFilePath(file)) throw new Error(`expected sensitive file: ${file}`);
    }
    for (const file of ['D:/proj/src/token.ts', 'D:/proj/notes/hello.txt', 'D:/proj/src/app.tsx']) {
      if (isSensitiveFilePath(file)) throw new Error(`normal file flagged sensitive: ${file}`);
    }
  });

  check('redaction-tokens-keys-credentials', () => {
    const { redactText, clipText } = privacy;
    const samples = {
      bearer: 'Authorization: Bearer abcdefghijklmnop123456',
      password: 'password=hunter2secret',
      openai: 'key sk-1234567890abcdefghijkl',
      github: 'ghp_1234567890abcdefghijklmnopqrstuvwx',
      aws: 'AKIAIOSFODNN7EXAMPLE',
      dbUrl: 'postgres://admin:pa55word@db.internal:5432/app',
      query: 'https://api.example.com/v1?token=xyz987654321&page=2',
      jwt: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c',
      pem: '-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEA\n-----END RSA PRIVATE KEY-----',
    };
    const input = Object.values(samples).join('\n');
    const result = redactText(input);
    for (const [name, sample] of Object.entries(samples)) {
      const secret = name === 'dbUrl' ? 'pa55word' : name === 'query' ? 'xyz987654321' : name === 'password' ? 'hunter2secret' : name === 'bearer' ? 'abcdefghijklmnop123456' : name === 'openai' ? 'sk-1234567890abcdefghijkl' : name === 'github' ? 'ghp_1234567890abcdefghijklmnopqrstuvwx' : name === 'aws' ? 'AKIAIOSFODNN7EXAMPLE' : name === 'jwt' ? 'eyJhbGciOiJIUzI1NiJ9' : 'MIIEowIBAAKCAQEA';
      if (result.text.includes(secret)) throw new Error(`secret leaked (${name}): ${result.text}`);
    }
    if (result.hits < 8) throw new Error(`expected many redactions, got ${result.hits}`);
    if (!result.text.includes('postgres://admin:[已脱敏]@db.internal:5432/app')) {
      throw new Error(`url credential shape wrong: ${result.text}`);
    }
    if (!result.text.includes('page=2')) throw new Error('non-sensitive query param should stay');
    const harmless = redactText('const tokenCount = 42; // 普通开发笔记 tokenizer');
    if (harmless.hits !== 0) throw new Error(`over-redacted normal text: ${harmless.text}`);
    if (!clipText('abcdef', 3).truncated || clipText('abcdef', 3).text !== 'abc…') {
      throw new Error('clipText failed');
    }
    if (clipText('abc', 10).truncated) throw new Error('clipText false positive');
  });

  check('ring-buffer-fixed-capacity', () => {
    const ring = new RingBuffer(3);
    for (let i = 1; i <= 5; i += 1) ring.push(i);
    if (ring.size !== 3 || ring.dropped !== 2) throw new Error('ring capacity/dropped wrong');
    if (JSON.stringify(ring.drain()) !== JSON.stringify([3, 4, 5])) {
      throw new Error('ring should keep newest items in order');
    }
    if (ring.size !== 0) throw new Error('ring should be empty after drain');
    [1, 2, 3].forEach((n) => ring.push(n));
    const removed = ring.removeWhere((n) => n % 2 === 0);
    if (removed !== 1 || JSON.stringify(ring.drain()) !== JSON.stringify([1, 3])) {
      throw new Error('ring removeWhere failed');
    }
  });

  check('gateway-blacklist-pause-and-batch-flush', () => {
    const flushed = [];
    const buffer = new RingBuffer(16);
    let now = 1_000_000;
    let active = { process: 'keepassxc', title: 'KeePassXC - 数据库' };
    const gateway = new PrivacyGateway({
      buffer,
      flush: (records) => flushed.push(...records),
      getActiveWindow: () => active,
      getBlacklist: () => ['myvault'],
      logger: { info() {}, warn() {}, error() {} },
      flushIntervalMs: 60_000,
      flushThreshold: 100,
      dedupeWindowMs: 12_000,
      now: () => now,
    });

    // 密码管理器窗口期间：剪贴板 / 书签全部拦截
    let result = gateway.ingest({ kind: 'clipboard', sourceLabel: '剪贴板', title: 't', detail: 'password=abc' });
    if (result.accepted || result.reason !== 'blacklist-window') throw new Error('clipboard should be blocked by keepass');
    result = gateway.ingest({ kind: 'bookmark', sourceLabel: '书签', title: 't', detail: 'd' });
    if (result.accepted || result.reason !== 'blacklist-window') throw new Error('bookmark should be blocked by keepass');

    // 隐身窗口标题
    active = { process: 'chrome', title: '新建无痕窗口 - Google Chrome' };
    result = gateway.ingest({ kind: 'window', sourceLabel: '窗口', title: '新建无痕窗口', detail: 'chrome', meta: { process: 'chrome' } });
    if (result.accepted || result.reason !== 'blacklist-window') throw new Error('incognito window should be blocked');

    // 自定义进程黑名单
    active = { process: 'MyVault', title: 'MyVault' };
    result = gateway.ingest({ kind: 'clipboard', sourceLabel: '剪贴板', title: 't', detail: 'my secret' });
    if (result.accepted || result.reason !== 'blacklist-window') throw new Error('custom blacklist should block');

    // 敏感文件
    active = { process: 'Code', title: 'notes.txt - VS Code' };
    result = gateway.ingest({ kind: 'file', sourceLabel: '文件变动', title: '.env', detail: '修改', meta: { path: 'D:/proj/.env' } });
    if (result.accepted || result.reason !== 'sensitive-file') throw new Error('sensitive file should be blocked');

    // 正常剪贴板：脱敏后进入环形缓冲，未达阈值不落库
    result = gateway.ingest({
      kind: 'clipboard',
      sourceLabel: '剪贴板',
      title: '剪贴板文本 · 30 字',
      detail: 'Authorization: Bearer abcdefghijklmnop123456 password=hunter2secret',
    });
    if (!result.accepted || !result.record) throw new Error('normal clipboard should pass');
    if (result.record.detail.includes('hunter2secret') || !result.record.detail.includes('[已脱敏]')) {
      throw new Error('gateway did not redact detail');
    }
    if (result.record.redactions < 2) throw new Error('redaction count missing');
    if (flushed.length !== 0 || gateway.buffered !== 1) throw new Error('should stay in ring buffer until flush');

    // 去重：12 秒内同内容拒绝
    let dup = gateway.ingest({ kind: 'clipboard', sourceLabel: '剪贴板', title: '剪贴板文本 · 30 字', detail: 'Authorization: Bearer abcdefghijklmnop123456 password=hunter2secret' });
    if (dup.accepted || dup.reason !== 'duplicate') throw new Error('duplicate should be rejected');
    now += 13_000;
    result = gateway.ingest({ kind: 'clipboard', sourceLabel: '剪贴板', title: '剪贴板文本 · 30 字', detail: 'Authorization: Bearer abcdefghijklmnop123456 password=hunter2secret' });
    if (!result.accepted || gateway.buffered !== 2) throw new Error('after dedupe window should accept');

    // 批量事务落库：一次 flush 交出全部缓冲
    const written = gateway.flushNow();
    if (written !== 2 || flushed.length !== 2 || gateway.buffered !== 0) {
      throw new Error(`batch flush expected 2 records, got written=${written} flushed=${flushed.length}`);
    }

    // 暂停：入站拒绝，缓冲在 pause() 时同步落盘
    gateway.pause();
    result = gateway.ingest({ kind: 'bookmark', sourceLabel: '书签', title: '书签', detail: 'd' });
    if (result.accepted || result.reason !== 'paused') throw new Error('paused gateway must reject ingest');
    gateway.resume();
  });

  check('gateway-rate-limit-prevents-flood', () => {
    const flushed = [];
    const buffer = new RingBuffer(200);
    let now = 5_000_000;
    const gateway = new PrivacyGateway({
      buffer,
      flush: (records) => flushed.push(...records),
      getActiveWindow: () => ({ process: 'Code', title: 'project - VS Code' }),
      getBlacklist: () => [],
      logger: { info() {}, warn() {}, error() {} },
      flushIntervalMs: 60_000,
      flushThreshold: 200,
      dedupeWindowMs: 12_000,
      now: () => now,
    });
    let accepted = 0;
    let limited = 0;
    for (let i = 0; i < 60; i += 1) {
      const res = gateway.ingest({
        kind: 'file',
        sourceLabel: '文件变动',
        title: `src/file-${i}.ts`,
        detail: '内容改动 · 10 B',
        meta: { path: `D:/proj/src/file-${i}.ts` },
      });
      if (res.accepted) accepted += 1;
      else if (res.reason === 'rate-limited') limited += 1;
    }
    if (accepted !== 45 || limited !== 15) {
      throw new Error(`rate limit expected 45 accepted / 15 limited, got ${accepted} / ${limited}`);
    }
    gateway.flushNow();
    if (flushed.length !== 45) throw new Error('rate-limited records must not reach storage');
  });

  console.log(`\nALL COLLECTOR UNIT CHECKS PASSED: ${passed}`);
} finally {
  for (const file of [outPrivacy, outRing, outGateway]) {
    try {
      fs.rmSync(file, { force: true });
    } catch {
      // ignore cleanup errors
    }
  }
}
