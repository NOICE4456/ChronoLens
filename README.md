<div align="center">

# ChronoLens · 时光切面

**本地优先的数字足迹与推理线索板**

把一天里的窗口、文件、截图与灵感碎片，切成可回溯的时间切片；再用证据、假设与结论，把「问题是怎么被一步步解决的」还原成一张清晰的因果图。

[![React](https://img.shields.io/badge/React-19-149ECA?style=flat-square&logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-6-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vite.dev/)
[![Electron](https://img.shields.io/badge/Electron-45-47848F?style=flat-square&logo=electron&logoColor=white)](https://www.electronjs.org/)
[![SQLite](https://img.shields.io/badge/SQLite-WAL_+_FTS5-003B57?style=flat-square&logo=sqlite&logoColor=white)](https://www.sqlite.org/)
[![Stage](https://img.shields.io/badge/Stage-v1.4_Desktop_+_Recall-0EA5E9?style=flat-square)](#v14-边界与后续计划)

[项目简介](#项目简介) · [界面预览](#界面预览) · [核心能力](#核心能力) · [桌面端与本地底座](#桌面端与本地底座) · [交互速查](#交互速查) · [快速开始](#快速开始) · [更新日志](CHANGELOG.md)

</div>

<a href="docs/screenshots/overview.png">
  <img src="docs/screenshots/overview.png" alt="ChronoLens 主工作台：时间切片、推理画布与有向证据链" width="100%">
</a>

<p align="center"><sub>主工作台 · 订单查询偶发超时与内存爬升（CH-2026-014）</sub></p>

## 项目简介

ChronoLens（时光切面）不是又一个番茄钟或笔记软件，而是一块**完全本地优先的「个人数字线索板」**：

- **时间线**：把当天打开的本地文件、窗口切换、剪贴板、截图与指标，按 5–15 分钟聚合为时间切片；
- **空间关联**：把碎片拖进画布，用有向连线串起证据、假设与结论；
- **回溯复盘**：拖动时间游标定位关键瞬间，一键导出带时间锚点、关系表与 Mermaid 因果图的 Markdown 复盘；
- **桌面本地底座**：Electron 桌面端通过安全的 IPC 连接本地 SQLite（WAL + FTS5 全文搜索），数据只保存在本机目录中。

> [!NOTE]
> 当前版本为 **v1.4.0**：在 Electron 桌面端、SQLite（WAL / FTS5）本地底座、低打扰采集管线与隐私网关之上，新增**时光切面切片引擎**（5–15 分钟时间窗 + 进程 / 项目相似度）、**截图 WebP 压缩 + pHash 去重 + utilityProcess 后台 OCR**（Windows 原生 OCR / tesseract 回退），以及 **FTS5 + 时间窗 + 来源类型混合召回**：搜索报错码或截图文字即可定位所在切面与上下文，点击画布结果会高亮对应画布节点与时间线切片。时间线画布仍使用内置 Mock Case。

## 界面预览

<table>
<tr>
<td width="50%"><img src="docs/screenshots/inspector.png" alt="右侧详情抽屉：假设状态、摘要、笔记与关联连线" width="100%"></td>
<td width="50%"><img src="docs/screenshots/export-preview.png" alt="Markdown 复盘预览：结论、假设表、关系表与时间锚点" width="100%"></td>
</tr>
<tr>
<td align="center"><sub>详情抽屉：状态切换、笔记自动保存与关联连线</sub></td>
<td align="center"><sub>Markdown 复盘：预览、一键复制与下载 .md</sub></td>
</tr>
</table>

<a href="docs/screenshots/local-data.png">
  <img src="docs/screenshots/local-data.png" alt="本地数据面板：SQLite 状态、全文搜索、目录规范与备份导出" width="100%">
</a>

<p align="center"><sub>本地数据面板（Ctrl+K）：SQLite WAL/FTS5 状态、全文搜索、目录规范、备份与导出</sub></p>

<a href="docs/screenshots/collector.png">
  <img src="docs/screenshots/collector.png" alt="采集管线与隐私网关面板：暂停控制、白名单目录、最近采集与物理删除" width="100%">
</a>

<p align="center"><sub>采集管线与隐私网关：暂停 30/60 分钟、白名单目录、脱敏后的最近采集、一键物理删除最近 1 小时</sub></p>

<a href="docs/screenshots/recall.png">
  <img src="docs/screenshots/recall.png" alt="本地召回：FTS5 混合检索、时光切面与 OCR 切片上下文" width="100%">
</a>

<p align="center"><sub>本地召回（Ctrl+Shift+F）：搜索报错码 / 截图 OCR 文字，点击结果高亮时光切面与上下文碎片</sub></p>

## 核心能力

| 能力 | 说明 |
| --- | --- |
| 时间切片 × 画布联动 | 点击切片或拖动时间游标，高亮当前切片事件及画布中的证据、相邻节点与连线；未入画布的事件可拖入或一键加入。 |
| 推理画布 | 节点拖拽、滚轮缩放、空格/中键平移、`Shift` 框选、多选删除；四向锚点拖出带箭头的有向连线。 |
| 假设驱动 | 一键新建假设卡，在「待验证 / 已支持 / 已反驳」间切换；证据、假设、结论三类卡片语义清晰。 |
| 四种关系语义 | `supports` 支持、`contradicts` 反驳、`causes` 导致、`next` 下一步，各自拥有独立的颜色与线型。 |
| 详情抽屉 | 展示时间戳、来源类型、摘要、可编辑笔记，以及折叠的原始日志与截图占位块；支持直接修改节点字段与连线关系。 |
| Markdown 复盘 | 生成结论卡、假设状态表、连线关系表、Mermaid 因果图与全部时间锚点，支持预览、复制、下载，桌面端可直接保存到 `exports/`。 |
| SQLite 本地底座 | Electron 主进程内置 SQLite（WAL + FTS5 trigram），自动迁移与种子数据、全文搜索（少于 3 字降级 LIKE）、`VACUUM INTO` 备份、Markdown 导出到磁盘。 |
| 自动保存与回退 | 桌面端通过 IPC 防抖写入 SQLite，退出前同步落盘；数据库不可用时自动回退到浏览器 `localStorage`。 |
| 低打扰采集管线 | 剪贴板轮询（900ms、400ms 尾沿防抖、2 万字上限、2 万以上丢弃 / 4 千字截断）、白名单目录 `fs.watch` 递归监听（同一路径 1200ms 防抖合并、仅采集元数据）、活跃窗口元数据（连续两次稳定才记录）、手动书签快捷键 `Ctrl+Shift+B`。 |
| 隐私网关 | 黑名单（密码管理器进程、隐身 / 无痕窗口标题、敏感文件名、自定义进程）→ 正则脱敏（Bearer / JWT / `sk-` / `ghp_` / `xoxb-` / `AKIA` / DB URL 密码 / 查询参数 Token / `key=value` 凭据 / 私钥块）→ 12 秒去重 → 来源滑窗限流 → 内存环形缓冲（400 条）→ 1500ms / 24 条批量事务写入 SQLite `captures` 表。 |
| 托盘控制 | 系统托盘常驻：暂停 30 / 60 分钟、恢复采集（到点自动恢复）、白名单目录添加 / 打开 / 移出、手动书签、截屏并 OCR、一键物理删除最近 1 小时、显示 / 隐藏主窗口、退出；关闭窗口默认隐藏到托盘继续后台采集。 |
| 时光切面切片引擎 | 5 分钟基础桶 + 最大 15 分钟跨度 + 5 分钟最大间隔，按进程 / 项目相似度合并连续桶；生成起止锚点、标题、摘要与来源 / 进程 / 项目统计，增量聚合批量让出事件循环。 |
| 截图 WebP + pHash + 后台 OCR | 截图（托盘 / 面板手动触发或传入文件）在独立 `utilityProcess` 中解码 → 感知哈希（pHash，汉明距离 ≤6 视为重复）→ 超 1920px 等比缩放 → WebP（质量 72）压缩；OCR 在 worker 中异步执行（Windows 原生 `Windows.Media.Ocr` 中英识别，其他平台 / 失败回退 tesseract CLI），OCR 文本同样经过敏感信息脱敏后再入库与建索引。 |
| 本地混合召回 | `recall_fts`（FTS5 trigram，归一化 CJK 空格与下划线，如 `ERR_5021` ↔ `ERR 5021`）+ 时间窗（15 分钟 / 1 小时 / 24 小时）+ 来源类型（剪贴板 / 文件 / 窗口 / 书签 / 截图 OCR / 切面 / 画布节点）过滤；短词（<3 字）自动 LIKE 兜底；点击结果高亮对应切面与上下文碎片，画布命中则关闭面板并定位高亮画布节点与时间线切片。 |
| 多 Case 工作区 | 顶部 Case 切换器内置两套完整 Mock Case，两者状态独立保存、互不影响。 |

### 节点与关系语义

| 节点类型 | 标识 | 用途 |
| --- | --- | --- |
| `event` 时间线证据 | 蓝色 | 窗口 / 剪贴板 / 文件改动 / 截图 / 日志 / 指标 |
| `hypothesis` 假设卡 | 黄 / 绿 / 红状态色 | 待验证 `pending`、已支持 `supported`、已反驳 `refuted` |
| `conclusion` 结论卡 | 琥珀色 | 归纳因果链与后续复盘动作 |

| 关系 | 含义 | 画布视觉 |
| --- | --- | --- |
| `supports` | 支持 | 绿色实线 |
| `contradicts` | 反驳 | 玫红虚线 |
| `causes` | 导致 | 琥珀色实线 |
| `next` | 下一步 | 天蓝点线 |

## 桌面端与本地底座

Electron 壳层采用 `main` / `preload` / `renderer` 隔离架构，渲染进程默认启用 `contextIsolation`、关闭 `nodeIntegration` 并开启 `sandbox`，仅通过 `preload` 暴露的 `window.chronolens` 调用白名单 IPC：

```text
Renderer (React)
   └─ window.chronolens（preload contextBridge）
        └─ ipcRenderer → ipcMain（electron/ipc.ts）
             └─ LocalDatabase（electron/db.ts，Node 内置 node:sqlite）
```

### IPC 通道

| 通道 | 作用 |
| --- | --- |
| `app:info` | 返回版本、运行时、SQLite 状态（WAL / FTS5 / 迁移记录）、表计数与数据目录 |
| `state:load` / `state:save` / `state:save-sync` | 读取、异步保存、退出前同步刷新完整工作区状态 |
| `search:query` | 全文搜索事件、假设、结论、原始日志与笔记；3 字及以上走 FTS5 trigram，短词自动 LIKE 兜底 |
| `db:backup` | 通过 `VACUUM INTO` 在 `backups/` 生成带时间戳的数据库快照 |
| `export:save` | 将 Markdown 复盘写入 `exports/`，自动处理重名文件 |
| `app:open-dir` | 在系统文件管理器中打开数据 / 备份 / 导出 / 附件 / 日志目录 |

### 本地数据目录规范

默认数据目录为 Electron `userData`（Windows 下 `%APPDATA%\ChronoLens`），可通过环境变量 `CHRONOLENS_DATA_DIR` 覆盖：

```text
<dataDir>/
├─ chronolens.db (+ chronolens.db-wal / -shm)   # SQLite WAL 模式
├─ backups/       # VACUUM INTO 数据库快照
├─ exports/       # Markdown 复盘导出
├─ attachments/   # 截图附件预留目录
└─ logs/main.log  # 主进程运行日志
```

### 数据表与迁移

- `schema_migrations` 记录版本化迁移：`initial_schema` 创建 `cases`、`slices`、`events`、`nodes`、`edges`、`settings` 与 FTS5 虚拟表 `search_fts`；`capture_pipeline` 创建 `captures` 采集记录表（`kind` 为 `clipboard / file / window / bookmark`，仅保存脱敏后的标题 / 正文与最小元数据）。
- 首次启动自动写入两套内置 Case 的种子数据；后续启动按 Case 增量补齐缺失数据。
- 全文搜索索引由保存流程同步重建，覆盖事件摘要 / 原始日志 / 笔记，以及假设卡和结论卡的标题、摘要与笔记；点击搜索结果可自动切换 Case 并定位到画布节点或时间线事件。
- 本地数据面板（左侧栏搜索按钮或 `Ctrl+K`）提供搜索、数据库备份、复盘保存、采集状态 / 暂停 / 白名单目录 / 最近采集 / 物理删除最近 1 小时，以及打开各数据目录。

## 采集管线与隐私网关

### 采集器（低打扰）

| 采集器 | 实现 | 防刷屏与隐私边界 |
| --- | --- | --- |
| 剪贴板 | 主进程每 900ms 轮询 `clipboard.readText()`，变化后 400ms 尾沿防抖，只保留最终内容 | 启动 / 恢复时以当前剪贴板为基线（暂停期间的复制不会被补采）；超过 20,000 字直接丢弃，落库截断到 4,000 字；密码管理器 / 隐身窗口前台时整段跳过 |
| 文件目录 | 仅监听白名单目录：`fs.watch` 递归（Windows / macOS，Linux 退回顶层）；同一路径 1,200ms 防抖合并 | 只采集路径 / 动作 / 大小 / mtime 元数据，**不读取文件内容**；忽略 `node_modules`、`.git`、`dist`、`release*`、`*.log`、`*.tmp`、`*-wal` 等噪声；应用数据目录永远不监听且不可加入白名单；`.env`、`id_rsa`、`credentials*`、`secrets*`、`*.pem`、`*.key`、`*.p12`、`cookies.sqlite` 等敏感文件名直接拦截 |
| 活跃窗口 | Windows：常驻 PowerShell 进程（P/Invoke `user32` 读取前台窗口，1.5s 间隔逐行 JSON）；macOS：`osascript`；Linux：`xdotool` + `/proc/<pid>/comm` | 只取进程名 / 窗口标题 / PID，不读取窗口内容；连续两次轮询一致才记录，过滤 Alt+Tab 中途窗口；同窗口 / 同标题不重复记录；黑名单进程或「无痕 / 隐身 / InPrivate / Incognito」窗口不记录 |
| 手动书签 | 全局快捷键 `Ctrl+Shift+B`，托盘菜单同款入口 | 记录当前活跃窗口与（脱敏后的）剪贴板摘要；命中黑名单或暂停中时忽略并通知 |

### 隐私网关流水线

```text
采集器候选 → ① 黑名单（密码管理器进程 / 隐身窗口 / 敏感文件 / 自定义进程）
           → ② 正则脱敏（Token / Key / 凭据 / 私钥 / URL 密码）
           → ③ 12 秒指纹去重 + 来源滑窗限流（文件 45/分钟、剪贴板 30/分钟、窗口 120/分钟、书签 30/分钟）
           → ④ 内存环形缓冲（400 条）
           → ⑤ 每 1.5 秒或满 24 条批量事务写入 SQLite captures
```

- 默认进程黑名单：KeePass / KeePassXC / 1Password / Bitwarden / LastPass / Dashlane / Enpass / RoboForm / Keeper / NordPass / ProtonPass / Authenticator 等；`collector_config_v1` 配置还可追加自定义进程。
- 脱敏只保留结构并替换为 `[已脱敏]`，同时只计数 `redactions` 而不保存原文；标题、正文与元数据字符串都会过一遍网关。
- **暂停 = 立即停止**：`pause(minutes)` 会同步关闭剪贴板轮询、目录监听、活跃窗口提供者并注销书签快捷键，再把暂停前的缓冲同步落盘；暂停期间不会产生任何新记录，到点自动恢复。
- **一键物理删除最近 1 小时**：丢弃内存缓冲中最近 1 小时记录，SQLite 开启 `secure_delete` 覆写删除页，执行 `DELETE` 后做 `PRAGMA wal_checkpoint(TRUNCATE)` + `VACUUM` 重写数据库文件，确保记录字节不残留；更早记录不受影响。
- **系统托盘**：动态显示「正在采集 / 已暂停至 HH:mm」、最近 1 小时条数；提供暂停 30 / 60 分钟、恢复、添加白名单目录（目录项可打开 / 移出）、手动书签、物理删除最近 1 小时、显示 / 隐藏主窗口、退出。关闭主窗口默认隐藏到托盘（`CHRONOLENS_CLOSE_TO_TRAY=0` 可恢复为直接退出）。
- 本地数据面板同步提供采集控制与最近 20 条采集记录（类型、时间、脱敏计数、标题、摘要），每 1.5 秒刷新状态。

## 时光切面与本地召回

### 切片引擎（`electron/recall/sliceEngine.ts`）

- **时间窗**：事件以本地时钟 5 分钟为桶对齐（`start_at` 一定是 5 分钟整数倍）；切片从首个事件所在桶开始，可向后最多扩展到 **15 分钟**，相邻事件间隔超过 **5 分钟**或超出 15 分钟跨度则另起新切片。
- **相似度**：窗口 / 剪贴板 / 书签 / 截图按进程名（`meta.process`）归属，文件事件按白名单根目录名（项目）归属；同一进程或同一项目才能合并到已有切片，无键剪贴板允许就近归入当前开放切片；不同项目即使时间相邻也保持独立切片。
- **增量与后台**：只读取 `slice_id IS NULL` 的未聚合碎片，每处理 40 条 `setImmediate` 让出事件循环，避免批量聚合卡住主窗口；结果回写 `captures.slice_id` / `screenshots.slice_id` 并更新 `time_slices` 与 `recall_fts`。
- **摘要**：标题形如 `electron · 窗口 + 截图` / `watch-dir · 文件`，摘要包含碎片数量与来源分布、进程 / 项目列表与前 3 条摘录（截图摘录取脱敏 OCR 文本）。
- **触发时机**：采集批次落库后 900ms 防抖调度、截图入库 / OCR 完成后刷新、每 60s 巡检兜底；`recall:aggregate-now` 可立即聚合。

### 截图处理与后台 OCR（`electron/workers/mediaWorker.ts`）

| 步骤 | 实现 |
| --- | --- |
| 采集入口 | 托盘「截屏并 OCR」/ 本地召回面板「截屏 OCR」调用 `desktopCapturer` 抓取主屏；`recall:capture-screenshot` 可传入 PNG / JPEG 路径；采集暂停或当前窗口命中隐私黑名单时拒绝截图 |
| 图像处理 | 独立 utilityProcess 中解码（`pngjs` / `jpeg-js`）→ 32×32 灰度 + 二维 DCT 感知哈希（64-bit，16 位十六进制）→ 长边超 1920 等比缩放 → `@jsquash/webp`（WASM、质量 72）写入 `screenshots/shot-*.webp` |
| pHash 去重 | 最近 24 小时截图汉明距离 ≤ 6 视为重复，直接跳过并删除本次 WebP；不新增记录 |
| OCR | 同一 worker 内串行执行：Windows 通过常驻编码脚本调用 **Windows.Media.Ocr**（默认 `zh-Hans-CN`，可用 `CHRONOLENS_OCR_LANG` 覆盖），macOS / Linux 或原生失败时回退 `tesseract` CLI；结果文本经 CJK 空格归一化 + 隐私脱敏（Token / 密码规则）后更新 `screenshots.ocr_text` 并写入 `recall_fts` |
| 非阻塞保障 | 图像解码、WebP 编码、OCR 全部发生在 `utilityProcess`，主进程只做轻量 IPC 与 SQLite 小事务；主窗口渲染进程不受影响（压测 rAF 平均 165fps、p95 8.4ms、0 掉帧） |

### 混合召回（`src/components/RecallModal.tsx`）

- 入口：左侧栏雷达按钮或 `Ctrl+Shift+F`。
- 顶部搜索框 + 时间窗下拉（全部 / 最近 15 分钟 / 1 小时 / 24 小时）+ 来源筛选（全部 / 剪贴板 / 文件 / 窗口 / 书签 / 截图 OCR / 时光切面 / 画布节点）+「截屏 OCR」按钮。
- 召回索引 `recall_fts`（FTS5 trigram）统一索引 capture、screenshot OCR 与 slice；查询与索引统一归一化（去 CJK 间空格、`_` → 空格），因此搜索 `ERR_5021`、`ERR 5021`、`数据库连接超时` 都能命中剪贴板错误与截图 OCR。
- 结果列表展示来源徽标、时间、所属切面时间范围与命中摘要；点击「切片 / 截图 / 采集」结果会在「时光切面」横条与右侧「切片上下文」高亮对应切面，并列出该切面的全部碎片（当前命中项单独高亮）。
- 合并既有画布 FTS 搜索：命中画布事件 / 假设 / 结论时显示「画布 · 证据 / 假设 / 结论」，点击关闭召回面板、自动切换 Case、选中并居中画布节点，同时把时间游标移动到对应时间点，高亮时间线切片与事件行。

### 新增数据表（迁移 `recall_pipeline`）

- `time_slices`：`id / start_at / end_at / title / summary / process_name / project_key / capture_count / kinds_json / processes_json / projects_json / created_at / updated_at`。
- `screenshots`：`id / created_at / slice_id / original_name / image_path / width / height / bytes / original_bytes / phash / ocr_text / ocr_status / ocr_engine / ocr_error / meta_json`。
- `captures.slice_id` 外键列；`recall_fts` FTS5（`entity_type / entity_id / kind / created_at / title / body`，trigram）。
- 「物理删除最近 1 小时」同时清理 `captures`、`screenshots`（含 WebP 文件）、重叠的 `time_slices` 与 `recall_fts` 行，再做 WAL 截断与 `VACUUM`。

## 交互速查

| 操作 | 方式 |
| --- | --- |
| 平移画布 | 空白处拖动 / 按住 `Space` 拖动 / 鼠标中键拖动 |
| 缩放画布 | 鼠标滚轮；工具栏 `−` / `100%` / `+` / 适应画布 |
| 移动节点 | 直接拖拽节点卡片 |
| 新建连线 | 从节点四侧锚点按住拖动到另一个节点或其锚点，松开后自动建立关系 |
| 选择 / 多选 | 单击节点或连线；`Shift` + 单击节点追加；`Shift` + 空白拖动框选；或开启工具栏「框选」 |
| 删除节点 / 连线 | 选中后按 `Delete` / `Backspace`，或使用详情抽屉中的删除按钮 |
| 切片联动 | 点击切片标题定位；拖动时间游标；点击事件行（已入画布的事件会居中显示） |
| 事件入画布 | 把左侧事件直接拖入画布，或点击事件行右侧「加入」 |
| 本地数据与搜索 | 左侧栏搜索按钮或 `Ctrl+K`；点击搜索结果定位对应节点 / 事件；面板内可暂停 / 恢复采集、管理白名单目录、物理删除最近 1 小时 |
| 手动书签 | 全局快捷键 `Ctrl+Shift+B`，或托盘菜单 / 本地数据面板中的「书签」按钮 |
| 系统托盘 | 托盘菜单可暂停 30 / 60 分钟、恢复、配置白名单目录、手动书签、截屏并 OCR、删除最近 1 小时、显示 / 隐藏 / 退出；关闭窗口默认隐藏到托盘 |
| 本地召回 | 左侧栏雷达按钮或 `Ctrl+Shift+F`；`Ctrl+Shift+F` 全局快捷键（窗口内）打开召回面板，支持来源 / 时间窗筛选与「截屏 OCR」 |
| 关闭抽屉 / 弹窗 | `Esc` 或点击关闭按钮 |
| 编辑与状态 | 在右侧详情抽屉中修改标题、摘要、笔记与假设状态，自动保存到 SQLite / 浏览器 |

## 内置示例 Case

| Case | 场景 | 时间切片 | 初始节点 | 初始连线 | 时间事件 | 初始未入画布 |
| --- | --- | --- | --- | --- | --- | --- |
| `CH-2026-014` 订单查询偶发超时与内存爬升 | 生产排障：P99 飙升 + 堆内存上涨，从告警到热修复 | 5 | 7（4 证据 + 2 假设 + 1 结论） | 7 | 8 | 4 |
| `CH-2026-009` 登录态刷新后偶发跳回登录页 | 预发排障：排除 Cookie 假设，定位多标签页并发刷新竞争 | 4 | 6（3 证据 + 2 假设 + 1 结论） | 5 | 5 | 2 |

主 Case 的初始因果链：

`告警触发 → 导出放量 / 并发化改动 → 游标泄漏假设（已支持） / 网关限流假设（已反驳） → 结论`

堆快照、网关指标、热修复与恢复确认 4 个事件保留在时间线中，等待拖入画布后继续扩展证据链。

## 快速开始

**环境要求**：Node.js 22 及以上（推荐 24；Electron 45 内置 Node 24.24 与 SQLite 3.54）。

```bash
git clone https://github.com/NOICE4456/ChronoLens.git
cd ChronoLens
npm install

npm run dev            # 浏览器模式（localStorage）
# 或
npm run desktop:dev    # Electron 桌面端开发模式（SQLite 本地底座）
```

桌面端首次运行会自动下载 Electron 二进制；若网络受限，可先设置镜像：

```bash
# PowerShell
$env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"; npm run desktop:setup
```

| 命令 | 作用 |
| --- | --- |
| `npm run dev` | 启动 Vite 开发服务器（浏览器模式） |
| `npm run build` | 执行 `tsc --noEmit` 类型检查并构建生产产物到 `dist/` |
| `npm run preview` | 本地预览生产构建 |
| `npm run electron:build` | 使用 esbuild 打包 `electron/` 主进程与 preload 到 `dist-electron/` |
| `npm run desktop:setup` | 检查并补齐 Electron 二进制 |
| `npm run desktop:dev` | 启动 Vite 开发服务器并拉起 Electron 桌面端 |
| `npm run desktop:start` | 构建前端与主进程后以桌面端启动 |
| `npm run desktop:pack` | 生成 Windows 免安装目录到 `release/win-unpacked/` |
| `npm run desktop:dist` | 生成 Windows NSIS 安装包到 `release/` |
| `npm run desktop:e2e` | 运行采集 / 召回单元自测，再真实启动 Electron 执行 12 项端到端回归（SQLite / IPC / 采集 / 脱敏 / 暂停 / 物理删除 / 切片 / 截图 WebP+pHash / OCR / 混合召回 / 帧率 / 重启恢复） |
| `npm run collector:test` | 仅运行隐私网关与采集纯逻辑自测（黑名单 / 脱敏 / 环形缓冲 / 去重限流 / 批量落库） |
| `npm run recall:test` | 仅运行切片引擎 / 召回索引 / pHash / 文本归一化纯逻辑自测 |

> [!TIP]
> 首次打开会自动载入内置 Mock Case。如果之前改动过内容，点击顶部栏最右侧的重置按钮并确认，即可恢复当前 Case 的示例数据。
>
> 桌面端默认关闭硬件加速以兼容远程桌面 / 受限环境；如本机 GPU 正常，可设置 `CHRONOLENS_ENABLE_GPU=1` 开启。

## 技术栈

| 层次 | 选型 |
| --- | --- |
| 前端框架 | React 19 + TypeScript 5.7 |
| 构建工具 | Vite 6（前端）、esbuild（Electron 主进程 / preload） |
| 样式 | Tailwind CSS 4 + 原生 CSS 变量，白色扁平低饱和主题 |
| 图标 | lucide-react |
| 画布 | 原生 DOM + SVG（无重型图编辑依赖） |
| 桌面壳层 | Electron 45（`contextIsolation` + `sandbox` + `contextBridge`） |
| 本地底座 | Node 内置 `node:sqlite`（WAL、外键、FTS5 trigram、`VACUUM INTO`、`secure_delete`） |
| 采集与隐私网关 | Electron 主进程采集器 + 原生 `fs.watch` + PowerShell（user32）/ osascript / xdotool 活跃窗口适配 + 正则脱敏 + 环形缓冲批量事务 |
| 切片与召回 | 增量切片引擎（5–15 分钟时间窗 + 进程 / 项目相似度）+ FTS5 trigram 混合检索（时间窗 / 来源过滤 / 短词 LIKE 兜底） |
| 截图与 OCR | `utilityProcess` 媒体 worker + `pngjs` / `jpeg-js` 解码 + `@jsquash/webp`（WASM）+ 自实现 pHash + Windows.Media.Ocr / tesseract 回退 |
| 托盘 | Electron `Tray` + `Menu` + `Notification` + `globalShortcut` |
| 打包 | electron-builder 26（Windows NSIS / 免安装目录） |
| 状态与持久化 | React 状态 + SQLite IPC（Web 模式降级 `localStorage`） |
| 端到端验证 | Playwright `_electron` + Node `node:sqlite` 只读校验 + esbuild 单元自测 |

## 项目结构

```text
ChronoLens/
├─ docs/screenshots/            # README 界面截图
├─ electron/
│  ├─ main.ts                   # Electron 主进程：窗口、单实例、托盘、关闭到托盘、生命周期
│  ├─ preload.ts                # contextBridge 暴露 window.chronolens
│  ├─ ipc.ts                    # IPC 通道注册、导出文件写入、采集控制 IPC
│  ├─ db.ts                     # SQLite 迁移、状态读写、FTS5 搜索、备份、captures / 切面 / 截图 / 召回索引
│  ├─ tray.ts                   # 系统托盘菜单：暂停/恢复、白名单目录、书签、截屏 OCR、物理删除
│  ├─ paths.ts                  # 数据目录规范与目录创建
│  ├─ logger.ts                 # 主进程日志文件
│  ├─ assets/                   # 托盘采集 / 暂停图标
│  ├─ collector/
│  │  ├─ service.ts             # 采集编排：暂停/恢复、白名单、书签、状态、删除最近 1 小时
│  │  ├─ privacy.ts             # 黑名单判断、敏感文件识别、正则脱敏
│  │  ├─ gateway.ts             # 隐私网关：去重/限流/环形缓冲/批量事务落库
│  │  ├─ ringBuffer.ts          # 固定容量内存环形缓冲
│  │  ├─ clipboard.ts           # 剪贴板轮询 + 防抖 + 长度上限
│  │  ├─ files.ts               # 白名单目录 fs.watch + 防抖 + 噪声过滤
│  │  └─ activeWindow.ts        # Windows PowerShell / macOS osascript / Linux xdotool
│  ├─ recall/
│  │  ├─ service.ts             # 切片调度、截图入库、OCR 调度、召回查询、上下文
│  │  ├─ sliceEngine.ts         # 5–15 分钟时间窗 + 进程/项目相似度切片聚合
│  │  ├─ phash.ts               # 64-bit 感知哈希（32×32 灰度 + 2D DCT）
│  │  ├─ text.ts                # CJK 空格 / 下划线归一化（索引与查询）
│  │  └─ mediaWorkerClient.ts   # 主进程 ↔ utilityProcess RPC 客户端
│  ├─ workers/
│  │  └─ mediaWorker.ts         # utilityProcess：图像解码 / WebP / pHash / 原生 OCR
├─ scripts/
│  ├─ build-electron.mjs        # esbuild 打包主进程 / preload / media worker 并复制资源
│  ├─ desktop-dev.mjs           # 桌面开发启动（Vite + Electron）
│  ├─ ensure-electron.mjs       # Electron 二进制检查 / 下载
│  ├─ collector-unit.mjs        # 隐私网关与采集纯逻辑单元自测
│  ├─ recall-unit.mjs           # 切片引擎 / pHash / 召回索引单元自测
│  ├─ fixtures/ocr-sample.png   # 含中文报错码的 OCR 测试截图
│  └─ desktop-e2e.mjs           # 桌面端端到端回归脚本
├─ public/favicon.svg
├─ src/
│  ├─ types/chronolens.ts       # 核心 TypeScript 数据模型
│  ├─ types/capture.ts          # 采集记录 / 状态 / 配置类型
│  ├─ types/recall.ts           # 时光切面 / 截图 / 召回命中类型
│  ├─ types/bridge.ts           # 桌面 IPC 桥接类型
│  ├─ data/mockCases.ts         # 两套内置 Mock Case 与种子画布
│  ├─ lib/
│  │  ├─ constants.ts           # 节点尺寸、状态、关系与来源元数据
│  │  ├─ geometry.ts            # 锚点、贝塞尔曲线与空闲落点搜索
│  │  ├─ markdown.ts            # Markdown 复盘生成器
│  │  ├─ storage.ts             # localStorage 读写与基础校验
│  │  ├─ desktopBridge.ts       # 桌面桥接获取
│  │  ├─ time.ts                # 时间游标与切片时间格式
│  │  └─ clipboard.ts           # 复制 / 下载降级工具
│  ├─ components/
│  │  ├─ TopBar.tsx             # Case 切换、记录状态、新建与导出入口
│  │  ├─ TimelineSidebar.tsx    # 时间游标与时间切片列表
│  │  ├─ Canvas.tsx             # 缩放、平移、拖拽、框选与拖放
│  │  ├─ NodeCard.tsx           # 证据 / 假设 / 结论三类节点卡
│  │  ├─ EdgeLayer.tsx          # 有向连线、箭头与关系标签
│  │  ├─ Inspector.tsx          # 右侧详情抽屉
│  │  ├─ ExportModal.tsx        # Markdown 复盘预览、复制与下载
│  │  ├─ LocalDataModal.tsx     # 本地数据面板：全文搜索、采集控制/记录、备份、导出、目录
│  │  ├─ RecallModal.tsx        # 本地召回：混合检索、切片条、上下文、截屏 OCR
│  │  └─ Modal / ResetModal / Toasts / SourceIcon
│  ├─ App.tsx                   # 状态编排、时间线联动、存储回退与快捷键
│  ├─ index.css                 # 主题、节点、抽屉与响应式样式
│  └─ main.tsx
├─ electron-builder.yml         # Windows 打包配置
├─ CHANGELOG.md                 # 开发日志与版本变更
└─ README.md
```

## 数据与持久化

| 运行形态 | 存储后端 | 说明 |
| --- | --- | --- |
| Electron 桌面端 | SQLite（`chronolens.db`） | 通过 IPC 加载与保存；120ms 防抖异步保存，退出前 `saveStateSync` 同步刷新；保存失败自动回退 `localStorage` 并提示 |
| 浏览器模式 | `localStorage` | 键 `chronolens:v1:state`，仅保存在当前浏览器 |

- 保存内容：当前 Case、`Mock Recording / Paused` UI 状态、每个 Case 的节点坐标、节点字段、假设状态、连线关系与未入画布事件笔记。
- 刷新或重启应用后自动恢复上次编辑结果；点击「重置示例数据」会清空当前 Case 的改动并重新写入种子数据（不影响其他 Case）。
- 采集数据独立存放于 `captures` 表（不进入 FTS 搜索索引）；采集配置（白名单目录、额外黑名单进程、暂停截止时间）存放在 `settings` 表的 `collector_config_v1` 键。
- 时光切面数据：`time_slices`（切片起止锚点 / 摘要）、`screenshots`（WebP 路径 / pHash / OCR 文本 / 状态）、`recall_fts`（FTS5 统一召回索引）；截图 WebP 文件保存在 `<dataDir>/screenshots/`。

## v1.4 边界与后续计划

| 类别 | 内容 |
| --- | --- |
| 已实现 | Web 前端主流程与两套 Mock Case、画布交互与复盘导出；Electron 桌面壳层、SQLite（WAL / FTS5）本地底座、IPC、目录规范与打包配置；四类采集器、隐私网关、环形缓冲批量落库、托盘控制与物理删除；5–15 分钟切片引擎、截图 WebP + pHash 去重 + utilityProcess 后台 OCR（Windows 原生 / tesseract 回退）、FTS5 + 时间窗 + 来源过滤混合召回与召回面板高亮 |
| 明确不包含 | OCR 截图画廊 / 图片预览、自定义 OCR 语言界面、切片手动合并 / 拆分编辑、采集记录自动并入 Mock 时间线画布、云同步、多用户账号、真实截图附件加载（`attachments/` 仅预留）、代码签名 |
| 后续计划（尚未实现） | 召回面板内截图缩略图预览、切片手动编辑与合并、OCR 引擎语言切换（`CHRONOLENS_OCR_LANG` 已支持环境变量）、真实采集切片与画布正式打通、macOS / Linux 打包与签名 |

## 更新日志

完整开发日志与验证记录见 [CHANGELOG.md](CHANGELOG.md)。

### v1.4.0 · 2026-12-18

- 新增**时光切面切片引擎**：5 分钟对齐基础桶 + 最大 15 分钟跨度 + 5 分钟最大间隔，结合进程 / 项目相似度增量聚合；生成起止锚点、标题、摘要与来源统计。
- 新增**截图处理管线**：截图在 `utilityProcess` 中解码 → 64-bit pHash 去重（汉明距离 ≤6）→ 缩放 → WebP 压缩；后台 OCR（Windows 原生 `Windows.Media.Ocr`，失败 / 非 Windows 回退 tesseract），OCR 文本脱敏后入库。
- 新增 **SQLite `recall_pipeline` 迁移**（`time_slices` / `screenshots` / `recall_fts` / `captures.slice_id`）与 **本地混合召回**：FTS5 trigram + 时间窗 + 来源类型过滤，CJK 空格与下划线归一化支持 `ERR_5021` ↔ `ERR 5021`。
- 新增**本地召回面板**（侧栏雷达按钮 / `Ctrl+Shift+F`）：切片横条、召回结果、切片上下文高亮、来源与时间筛选、截屏 OCR 按钮；画布命中点击后高亮画布节点与时间线切片。
- 托盘新增「截屏并 OCR」；本地数据面板计数新增切面 / 截图；新增 `recall:test`；`desktop:e2e` 扩展至 12 项并验证后台 OCR/索引期间主窗口帧率。

### v1.3.0 · 2026-12-18

- 新增低打扰采集管线：剪贴板轮询（防抖 + 长度上限）、白名单目录 `fs.watch` 递归监听（防抖合并 + 噪声过滤）、活跃窗口元数据（Windows PowerShell / macOS osascript / Linux xdotool）、手动书签全局快捷键 `Ctrl+Shift+B`。
- 新增隐私网关：密码管理器 / 隐身窗口 / 敏感文件黑名单 → 正则脱敏 Token / Key / 凭据 → 指纹去重与来源滑窗限流 → 内存环形缓冲 → 批量事务写入 SQLite `captures`（迁移 `capture_pipeline`）。
- 新增系统托盘控制：暂停 30 / 60 分钟、到点自动恢复、白名单目录添加 / 打开 / 移出、手动书签、一键物理删除最近 1 小时（`secure_delete` + WAL 截断 + `VACUUM`）、显示 / 隐藏 / 退出；关闭主窗口默认隐藏到托盘继续采集。
- 本地数据面板新增采集状态、暂停 / 恢复、白名单目录、最近采集记录与物理删除入口；新增 `collector:test` 与强化后的 `desktop:e2e`。

### v1.2.0 · 2026-12-18

- 新增 Electron 桌面壳层：主进程单实例、外链拦截、渲染进程沙箱、preload 通过 `contextBridge` 暴露受控 IPC。
- 接入 SQLite 本地底座：`node:sqlite`（WAL、外键、busy_timeout）、`schema_migrations` 版本化迁移、种子 Case 自动补齐、FTS5 trigram 全文搜索（短词 LIKE 兜底）。
- 打通 IPC 与目录规范：`state:load/save/save-sync`、`search:query`、`db:backup`（`VACUUM INTO`）、`export:save`、`app:info`、`app:open-dir`；统一 `chronolens.db`、`backups/`、`exports/`、`attachments/`、`logs/` 目录。
- 新增「本地数据」面板（`Ctrl+K`）：展示 SQLite 状态 / 表计数 / 目录结构，支持全文搜索并点击结果定位画布节点或时间线事件、数据库备份、复盘保存与打开目录。
- 新增桌面端启动与打包脚本（`desktop:dev` / `desktop:start` / `desktop:pack` / `desktop:dist` / `desktop:e2e`）与 Windows NSIS 配置。

### v1.1.0 · 2026-12-18

- 界面切换为白色扁平主题：暖白底、中性灰文字与低饱和陶土色强调，移除渐变、彩色光晕与毛玻璃效果。
- 精简界面文案并统一抽屉标题与来源标签，重新生成三张浅色界面截图。

### v1.0.0 · 2026-12-18

- 完成 React + TypeScript + Vite + Tailwind CSS 工作台骨架、时间切片联动、原生画布交互、四向锚点有向连线、详情抽屉、Markdown 复盘与本地持久化。
- 内置两套 Mock Case，并通过类型检查、生产构建与端到端交互验证。

<div align="center">

**ChronoLens · 时光切面**

把碎片放回时间，把推理留在画布。

</div>
