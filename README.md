<div align="center">

# ChronoLens · 时光切面

**本地优先的数字足迹与推理线索板**

把一天里的窗口、文件、截图与灵感碎片，切成可回溯的时间切片；再用证据、假设与结论，把「问题是怎么被一步步解决的」还原成一张清晰的因果图。

[![React](https://img.shields.io/badge/React-19-149ECA?style=flat-square&logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-6-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vite.dev/)
[![Electron](https://img.shields.io/badge/Electron-45-47848F?style=flat-square&logo=electron&logoColor=white)](https://www.electronjs.org/)
[![SQLite](https://img.shields.io/badge/SQLite-WAL_+_FTS5-003B57?style=flat-square&logo=sqlite&logoColor=white)](https://www.sqlite.org/)
[![Stage](https://img.shields.io/badge/Stage-v1.2_Desktop_+_Web-0EA5E9?style=flat-square)](#v12-边界与后续计划)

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
> 当前版本为 **v1.2.0**：包含 React 前端与 Electron 桌面壳层，桌面端已接入 SQLite（WAL / FTS5）本地底座、IPC 与数据目录规范；真实系统级采集（窗口钩子 / 剪贴板轮询 / 文件监听 / OCR）仍未接入，时间线事件仍为内置 Mock Case。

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

- `schema_migrations` 记录版本化迁移，当前迁移 `initial_schema` 创建 `cases`、`slices`、`events`、`nodes`、`edges`、`settings` 与 FTS5 虚拟表 `search_fts`。
- 首次启动自动写入两套内置 Case 的种子数据；后续启动按 Case 增量补齐缺失数据。
- 全文搜索索引由保存流程同步重建，覆盖事件摘要 / 原始日志 / 笔记，以及假设卡和结论卡的标题、摘要与笔记；点击搜索结果可自动切换 Case 并定位到画布节点或时间线事件。
- 本地数据面板（左侧栏搜索按钮或 `Ctrl+K`）提供搜索、数据库备份、复盘保存与打开各数据目录。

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
| 本地数据与搜索 | 左侧栏搜索按钮或 `Ctrl+K`；点击搜索结果定位对应节点 / 事件 |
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
| `npm run desktop:e2e` | 真实启动 Electron 的端到端回归（SQLite / IPC / 搜索 / 备份 / 导出 / 重启恢复） |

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
| 本地底座 | Node 内置 `node:sqlite`（WAL、外键、FTS5 trigram、`VACUUM INTO`） |
| 打包 | electron-builder 26（Windows NSIS / 免安装目录） |
| 状态与持久化 | React 状态 + SQLite IPC（Web 模式降级 `localStorage`） |
| 端到端验证 | Playwright `_electron` + Node `node:sqlite` 只读校验 |

## 项目结构

```text
ChronoLens/
├─ docs/screenshots/            # README 界面截图
├─ electron/
│  ├─ main.ts                   # Electron 主进程：窗口、单实例、安全策略、生命周期
│  ├─ preload.ts                # contextBridge 暴露 window.chronolens
│  ├─ ipc.ts                    # IPC 通道注册、导出文件写入
│  ├─ db.ts                     # SQLite 迁移、状态读写、FTS5 搜索、备份
│  ├─ paths.ts                  # 数据目录规范与目录创建
│  └─ logger.ts                 # 主进程日志文件
├─ scripts/
│  ├─ build-electron.mjs        # esbuild 打包主进程 / preload
│  ├─ desktop-dev.mjs           # 桌面开发启动（Vite + Electron）
│  ├─ ensure-electron.mjs       # Electron 二进制检查 / 下载
│  └─ desktop-e2e.mjs           # 桌面端端到端回归脚本
├─ public/favicon.svg
├─ src/
│  ├─ types/chronolens.ts       # 核心 TypeScript 数据模型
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
│  │  ├─ LocalDataModal.tsx     # 本地数据面板：全文搜索、备份、导出、目录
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

## v1.2 边界与后续计划

| 类别 | 内容 |
| --- | --- |
| 已实现 | Web 前端主流程、两套 Mock Case、时间切片联动、画布交互、详情抽屉、Markdown 复盘、`localStorage` 持久化；Electron 桌面壳层、SQLite（WAL / FTS5）本地底座、版本化迁移、全文搜索与结果定位、数据库备份、Markdown 导出到磁盘、日志与数据目录规范、NSIS 打包配置 |
| 明确不包含 | 系统级钩子、文件系统监听、剪贴板轮询、OCR 推理、多用户账号、云同步、复杂设置页、真实截图附件加载（`attachments/` 仅预留） |
| 后续计划（尚未实现） | 真实本地采集（窗口 / 文件 / 剪贴板 / 截图）、OCR 文本提取、截图附件真实预览、更多复盘模板与导出格式、搜索索引覆盖时间切片、跨平台打包与代码签名 |

## 更新日志

完整开发日志与验证记录见 [CHANGELOG.md](CHANGELOG.md)。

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
