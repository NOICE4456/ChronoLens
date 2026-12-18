import type {
  CaseDefinition,
  CaseWorkspace,
  PersistedState,
} from '../types/chronolens';

const CASE_ORDER_API: CaseDefinition = {
  id: 'order-api-latency',
  code: 'CH-2026-014',
  title: '订单查询偶发超时与内存爬升',
  subtitle: 'order-api · 生产环境 · 09:10 – 10:00',
  description:
    '每 40–60 分钟出现一次 P99 飙升，Pod 内存单边上涨。围绕告警、导出放量、堆快照与热修复，还原一条可验证的因果链。',
  timeStartLabel: '09:10',
  timeEndLabel: '10:00',
  durationMinutes: 50,
  slices: [
    {
      id: 'sl-1',
      order: 1,
      startMinute: 0,
      endMinute: 5,
      title: '告警触发',
      hint: 'P99 突破 8s，Pod 内存逼近上限',
    },
    {
      id: 'sl-2',
      order: 2,
      startMinute: 5,
      endMinute: 15,
      title: '导出接口放量',
      hint: '批量导出并发化上线，调用量抬升',
    },
    {
      id: 'sl-3',
      order: 3,
      startMinute: 15,
      endMinute: 25,
      title: '证据分叉',
      hint: '堆快照指向游标对象，网关限流假设被排除',
    },
    {
      id: 'sl-4',
      order: 4,
      startMinute: 25,
      endMinute: 40,
      title: '热修复灰度',
      hint: '补齐 finally 释放游标，并发度降为 4',
    },
    {
      id: 'sl-5',
      order: 5,
      startMinute: 40,
      endMinute: 50,
      title: '指标回落',
      hint: 'P99 与堆内存恢复基线，观察确认',
    },
  ],
  events: [
    {
      id: 'ev-alert',
      sliceId: 'sl-1',
      offsetMinute: 2.13,
      timestamp: '09:12:08',
      sourceType: 'metric',
      sourceLabel: 'Grafana 告警',
      title: 'order-api P99 延迟突破 8s',
      summary: '连续 5 分钟 P99 > 8s，错误率仅 0.4%，排除大面积不可用。',
      rawLog:
        '[09:12:08] ALERT order-api-p99-high\nseverity=critical  value=8.42s  threshold=2s\nsum(rate(http_request_duration_seconds_bucket{job="order-api",le="2"}[5m]))\n  / sum(rate(http_request_duration_seconds_count{job="order-api"}[5m])) = 0.19',
      screenshotHint: 'grafana-p99-0912.png · 1600 × 900',
    },
    {
      id: 'ev-export',
      sliceId: 'sl-2',
      offsetMinute: 8.37,
      timestamp: '09:18:22',
      sourceType: 'log',
      sourceLabel: '应用日志',
      title: '批量导出接口开始放量',
      summary: 'POST /orders/export 三分钟内收到 42 次调用，每个任务 8 路并发分页。',
      rawLog:
        '[09:18:22] INFO  http  POST /orders/export 202 18ms\n[09:18:23] INFO  export task=exp_81f2 pages=128 concurrency=8\n[09:19:05] WARN  pool  active=48/50 waiting=17\n[09:20:41] WARN  pool  active=50/50 waiting=31',
    },
    {
      id: 'ev-diff',
      sliceId: 'sl-2',
      offsetMinute: 11.17,
      timestamp: '09:21:10',
      sourceType: 'file',
      sourceLabel: '文件改动',
      title: 'orderExportHandler.ts 改为并发分页',
      summary: 'commit 9f3c2a1：串行分页改为 Promise.all 并发 8 路，未补资源释放。',
      rawLog: `commit 9f3c2a1  (author: lin.wei  09:21:10)
  src/export/orderExportHandler.ts
- for (const page of pages) {
-   await writePage(page);
- }
+ await Promise.all(
+   pages.map(async (page) => writePage(await db.query(page.sql)))
+ );`,
    },
    {
      id: 'ev-mem',
      sliceId: 'sl-1',
      offsetMinute: 3.67,
      timestamp: '09:13:40',
      sourceType: 'window',
      sourceLabel: '容器监控',
      title: 'Pod 堆内存升至 1.8GB / 2GB',
      summary: 'order-api-7c9d 堆内存爬升 640MB，Full GC 后几乎不回落。',
      rawLog:
        'container=order-api-7c9d  heap_used=1.82GiB  heap_limit=2.00GiB\nheap_after_full_gc=1.71GiB  gc_pause_p99=680ms\ncpu_throttled=18.4%  restart_count=0',
      screenshotHint: 'container-memory-0913.png · 1440 × 810',
    },
    {
      id: 'ev-gc',
      sliceId: 'sl-3',
      offsetMinute: 18.08,
      timestamp: '09:28:05',
      sourceType: 'screenshot',
      sourceLabel: '堆快照',
      title: 'Heap Snapshot 指向 PgCursor 滞留',
      summary: '312MB Retained Size 集中在 PgCursor 与 RowDescription，数量与导出任务吻合。',
      rawLog:
        'Retained Heap: 312 MB\n  └─ PgCursor (1,284 instances)\n     └─ ResultStream → Buffer[] (avg 243 KB)\n        └─ referenced by orderExportHandler.ts:88',
      screenshotHint: 'heap-snapshot-0928.png · 1920 × 1080',
    },
    {
      id: 'ev-gateway',
      sliceId: 'sl-3',
      offsetMinute: 21.67,
      timestamp: '09:31:40',
      sourceType: 'metric',
      sourceLabel: '网关指标',
      title: '上游网关 429 比例仅 0.02%',
      summary: '限流命中远低于阈值，且长尾发生在网关之后，不支持网关限流假设。',
      rawLog:
        'gateway=prod-edge-03  5m window\nrate_429=0.02%  rate_5xx=0.00%  p99_upstream=9.10s\nescape_hatch_triggers=0',
      screenshotHint: 'gateway-429-0931.png · 1280 × 720',
    },
    {
      id: 'ev-fix',
      sliceId: 'sl-4',
      offsetMinute: 32.25,
      timestamp: '09:42:15',
      sourceType: 'file',
      sourceLabel: '热修复',
      title: '补丁：finally 中释放数据库游标',
      summary: 'PR #482 为分页循环补充 try / finally { cursor.close() }，并发度降为 4。',
      rawLog: `commit c41b8de  (PR #482)
  src/export/orderExportHandler.ts
+ try {
+   await Promise.all(pages.map(writePage));
+ } finally {
+   await cursor.close();
+ }
+ // EXPORT_CONCURRENCY: 8 -> 4`,
    },
    {
      id: 'ev-recover',
      sliceId: 'sl-5',
      offsetMinute: 46.5,
      timestamp: '09:56:30',
      sourceType: 'log',
      sourceLabel: '恢复确认',
      title: 'P99 回落至 240ms，堆内存稳定',
      summary: '热修复全量后 14 分钟，P99 恢复基线，堆内存回落至 420MB。',
      rawLog:
        '[09:56:30] INFO  rollout  order-api 100% patched (rev c41b8de)\n[09:56:30] INFO  metrics  p99=240ms  heap_used=420MiB\n[09:56:30] INFO  pool     active=6/50  waiting=0',
    },
  ],
};

const CASE_AUTH_LOOP: CaseDefinition = {
  id: 'auth-refresh-loop',
  code: 'CH-2026-009',
  title: '登录态刷新后偶发跳回登录页',
  subtitle: 'web-bff · 预发环境 · 14:00 – 14:40',
  description:
    '用户切换标签页后偶发被踢出。沿时间切片核对 Cookie 假设与并发刷新竞争，定位 refresh token 轮换冲突。',
  timeStartLabel: '14:00',
  timeEndLabel: '14:40',
  durationMinutes: 40,
  slices: [
    {
      id: 'a-sl-1',
      order: 1,
      startMinute: 0,
      endMinute: 10,
      title: '首次复现',
      hint: '两个标签页先后被重定向到登录页',
    },
    {
      id: 'a-sl-2',
      order: 2,
      startMinute: 10,
      endMinute: 20,
      title: 'Cookie 属性核对',
      hint: '抓包发现 refresh 响应疑似缺少 SameSite 属性',
    },
    {
      id: 'a-sl-3',
      order: 3,
      startMinute: 20,
      endMinute: 30,
      title: '并发刷新复现',
      hint: '401 invalid_grant 暴露 refresh token 轮换竞争',
    },
    {
      id: 'a-sl-4',
      order: 4,
      startMinute: 30,
      endMinute: 40,
      title: '修复与验证',
      hint: '单飞队列合并刷新请求，观察 10 分钟无复现',
    },
  ],
  events: [
    {
      id: 'a-ev-login',
      sliceId: 'a-sl-1',
      offsetMinute: 3.33,
      timestamp: '14:03:20',
      sourceType: 'log',
      sourceLabel: '接入层日志',
      title: '两个标签页先后跳回登录页',
      summary: '同一账号在 12 秒内两次触发 /login?expired=1，其余会话正常。',
      rawLog:
        '[14:03:20] INFO auth  GET /login?expired=1 302  (session=s_29f1)\n[14:03:32] INFO auth  GET /login?expired=1 302  (session=s_29f1)',
    },
    {
      id: 'a-ev-cookie',
      sliceId: 'a-sl-2',
      offsetMinute: 12.17,
      timestamp: '14:12:10',
      sourceType: 'clipboard',
      sourceLabel: '剪贴板',
      title: 'Set-Cookie 缺少 SameSite=None; Secure',
      summary: '从抓包工具复制到剪贴板的 refresh 响应头，初步怀疑跨站 Cookie 被丢弃。',
      rawLog:
        'HTTP/1.1 200 OK\nSet-Cookie: refresh_token=rt_***; Path=/auth; HttpOnly\nSet-Cookie: session_id=s_29f1; Path=/; HttpOnly',
    },
    {
      id: 'a-ev-concurrent',
      sliceId: 'a-sl-3',
      offsetMinute: 21.5,
      timestamp: '14:21:30',
      sourceType: 'log',
      sourceLabel: '认证服务',
      title: '并发刷新返回 401 invalid_grant',
      summary: '两个标签页同时 POST /auth/refresh，后到请求的旧 refresh token 已被轮换。',
      rawLog:
        '[14:21:30.112] POST /auth/refresh 200  rotate=rt_8b1 → rt_8b2\n[14:21:30.168] POST /auth/refresh 401  error=invalid_grant\n  reason=refresh_token_already_rotated\n  cookie_sent=true  token=rt_8b1',
      screenshotHint: 'network-waterfall-1421.png · 1440 × 860',
    },
    {
      id: 'a-ev-verify',
      sliceId: 'a-sl-4',
      offsetMinute: 32.0,
      timestamp: '14:32:00',
      sourceType: 'window',
      sourceLabel: '预发控制台',
      title: '同域部署下 Cookie 携带正常',
      summary: '预发与生产均为同域部署，401 请求携带了有效 Cookie，排除 Cookie 丢失。',
      rawLog:
        'origin=https://console.pre.example.com\napi=https://console.pre.example.com/bff\nrequest_cookie_present=true  set_cookie_applied=true',
    },
    {
      id: 'a-ev-fix',
      sliceId: 'a-sl-4',
      offsetMinute: 36.0,
      timestamp: '14:36:00',
      sourceType: 'file',
      sourceLabel: '修复提交',
      title: 'refresh 请求合并为单飞队列',
      summary: 'PR #317 在 BFF 层合并并发 refresh，同一时刻只允许一个轮换请求。',
      rawLog: `commit 71d0a6c  (PR #317)
  src/auth/refreshCoordinator.ts
+ const inflight = new Map<string, Promise<Session>>();
+ export function refreshOnce(id) {
+   return inflight.get(id) ?? createRefresh(id);
+ }`,
    },
  ],
};

export const CASES: CaseDefinition[] = [CASE_ORDER_API, CASE_AUTH_LOOP];

export const DEFAULT_CASE_ID = CASE_ORDER_API.id;

const SEED_WORKSPACES: Record<string, CaseWorkspace> = {
  [CASE_ORDER_API.id]: {
    nodes: [
      {
        id: 'n-alert',
        nodeType: 'event',
        eventId: 'ev-alert',
        x: 48,
        y: 30,
        note: '首条硬信号：P99 8.42s，但错误率只有 0.4%，更像资源堆积而非流量打满。',
      },
      {
        id: 'n-export',
        nodeType: 'event',
        eventId: 'ev-export',
        x: 48,
        y: 224,
        note: '',
      },
      {
        id: 'n-mem',
        nodeType: 'event',
        eventId: 'ev-mem',
        x: 48,
        y: 418,
        note: 'Full GC 后仍占 1.71GB，先记录“不回落”这一关键特征。',
      },
      {
        id: 'n-diff',
        nodeType: 'event',
        eventId: 'ev-diff',
        x: 48,
        y: 612,
        note: '',
      },
      {
        id: 'n-hyp-gateway',
        nodeType: 'hypothesis',
        title: '上游网关限流是主因',
        summary: '网关 429 引发重试风暴放大长尾延迟，与订单服务堆内存无关。',
        status: 'refuted',
        x: 432,
        y: 132,
        note: '首轮猜测。堆内存单边上涨 + 429 仅 0.02%，两条证据已足以反驳。',
        createdAt: 1,
      },
      {
        id: 'n-hyp-cursor',
        nodeType: 'hypothesis',
        title: '导出任务未释放数据库游标',
        summary: '并发分页导出缺少 cursor.close()，游标与结果缓冲滞留推高堆内存。',
        status: 'supported',
        x: 432,
        y: 458,
        note: '三条证据同时指向资源释放缺陷；补丁上线后指标恢复，可升级为结论。',
        createdAt: 2,
      },
      {
        id: 'n-conclusion',
        nodeType: 'conclusion',
        title: '游标泄漏是本次超时的直接根因',
        summary: '并发导出 + 游标未释放 → 堆内存爬升 → GC 停顿放大 P99；热修复后恢复。',
        x: 852,
        y: 460,
        note: '复盘动作：为导出任务增加“打开游标数 / 活跃任务数”监控与告警。',
        createdAt: 3,
      },
    ],
    edges: [
      {
        id: 'ed-1',
        source: 'n-alert',
        target: 'n-export',
        sourceHandle: 'bottom',
        targetHandle: 'top',
        relation: 'next',
      },
      {
        id: 'ed-2',
        source: 'n-export',
        target: 'n-hyp-gateway',
        sourceHandle: 'right',
        targetHandle: 'left',
        relation: 'supports',
      },
      {
        id: 'ed-3',
        source: 'n-mem',
        target: 'n-hyp-gateway',
        sourceHandle: 'right',
        targetHandle: 'bottom',
        relation: 'contradicts',
      },
      {
        id: 'ed-4',
        source: 'n-export',
        target: 'n-hyp-cursor',
        sourceHandle: 'right',
        targetHandle: 'left',
        relation: 'supports',
      },
      {
        id: 'ed-5',
        source: 'n-mem',
        target: 'n-hyp-cursor',
        sourceHandle: 'right',
        targetHandle: 'left',
        relation: 'supports',
      },
      {
        id: 'ed-6',
        source: 'n-diff',
        target: 'n-hyp-cursor',
        sourceHandle: 'right',
        targetHandle: 'left',
        relation: 'supports',
      },
      {
        id: 'ed-7',
        source: 'n-hyp-cursor',
        target: 'n-conclusion',
        sourceHandle: 'right',
        targetHandle: 'left',
        relation: 'causes',
      },
    ],
    looseEventNotes: {
      'ev-gc': '堆快照中的 1,284 个 PgCursor 与 42 个导出任务 × 8 路并发量级吻合。',
    },
  },
  [CASE_AUTH_LOOP.id]: {
    nodes: [
      {
        id: 'a-n-login',
        nodeType: 'event',
        eventId: 'a-ev-login',
        x: 44,
        y: 40,
        note: '',
      },
      {
        id: 'a-n-cookie',
        nodeType: 'event',
        eventId: 'a-ev-cookie',
        x: 44,
        y: 250,
        note: '属性确实缺失，但预发与生产同域，先保留疑问。',
      },
      {
        id: 'a-n-concurrent',
        nodeType: 'event',
        eventId: 'a-ev-concurrent',
        x: 44,
        y: 460,
        note: 'cookie_sent=true 说明凭证送达了，被拒的是已被轮换的 refresh token。',
      },
      {
        id: 'a-n-hyp-cookie',
        nodeType: 'hypothesis',
        title: 'Cookie 配置错误导致凭证丢失',
        summary: 'refresh 响应缺少 SameSite=None; Secure，跨站场景下会话 Cookie 被浏览器丢弃。',
        status: 'refuted',
        x: 430,
        y: 92,
        note: '同域部署 + 请求携带有效 Cookie，已排除。',
        createdAt: 1,
      },
      {
        id: 'a-n-hyp-race',
        nodeType: 'hypothesis',
        title: '多标签页并发刷新触发轮换竞争',
        summary: '两个标签页同时用旧 refresh token 换票，后到请求触发 invalid_grant 并被登出。',
        status: 'supported',
        x: 430,
        y: 432,
        note: '单飞队列补丁观察 10 分钟无复现，支持该假设。',
        createdAt: 2,
      },
      {
        id: 'a-n-conc',
        nodeType: 'conclusion',
        title: '刷新请求未合并导致会话被吊销',
        summary: '并发 refresh 让旧 token 被轮换后再次使用；在 BFF 层合并刷新请求即可消除。',
        x: 830,
        y: 434,
        note: '后续：为 refresh 401 增加 token family 追踪日志。',
        createdAt: 3,
      },
    ],
    edges: [
      {
        id: 'a-ed-1',
        source: 'a-n-login',
        target: 'a-n-cookie',
        sourceHandle: 'bottom',
        targetHandle: 'top',
        relation: 'next',
      },
      {
        id: 'a-ed-2',
        source: 'a-n-cookie',
        target: 'a-n-hyp-cookie',
        sourceHandle: 'right',
        targetHandle: 'left',
        relation: 'supports',
      },
      {
        id: 'a-ed-3',
        source: 'a-n-concurrent',
        target: 'a-n-hyp-cookie',
        sourceHandle: 'right',
        targetHandle: 'bottom',
        relation: 'contradicts',
      },
      {
        id: 'a-ed-4',
        source: 'a-n-concurrent',
        target: 'a-n-hyp-race',
        sourceHandle: 'right',
        targetHandle: 'left',
        relation: 'supports',
      },
      {
        id: 'a-ed-5',
        source: 'a-n-hyp-race',
        target: 'a-n-conc',
        sourceHandle: 'right',
        targetHandle: 'left',
        relation: 'causes',
      },
    ],
    looseEventNotes: {},
  },
};

export function getCaseDefinition(caseId: string): CaseDefinition {
  return CASES.find((item) => item.id === caseId) ?? CASES[0];
}

export function createSeedWorkspace(caseId: string): CaseWorkspace {
  const seed = SEED_WORKSPACES[caseId] ?? SEED_WORKSPACES[DEFAULT_CASE_ID];
  return structuredClone(seed);
}

export function createInitialPersistedState(): PersistedState {
  const workspaces: Record<string, CaseWorkspace> = {};
  for (const caseDef of CASES) {
    workspaces[caseDef.id] = createSeedWorkspace(caseDef.id);
  }
  return {
    version: 1,
    activeCaseId: DEFAULT_CASE_ID,
    recording: true,
    workspaces,
  };
}
