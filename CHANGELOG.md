# 开发日志 / CHANGELOG

记录 ChronoLens 的重要变更、验证结果与后续计划。版本号遵循语义化版本，格式参考 Keep a Changelog。

## [v1.2.0] - 2026-12-18

桌面端落地：Electron 壳层 + SQLite（WAL / FTS5）本地底座 + IPC + 目录规范。

### 新增

- **Electron 桌面壳层**（`electron/main.ts`）：单实例锁、窗口尺寸与最小尺寸约束、外链经系统浏览器打开并拦截页内导航、开发态 `F12` 开发者工具、渲染进程 `contextIsolation: true` / `nodeIntegration: false` / `sandbox: true`；默认关闭硬件加速（`CHRONOLENS_ENABLE_GPU=1` 可开启），避免 Windows 远程桌面 / 受限环境 GPU 进程崩溃导致白屏。
- **受控 IPC 桥**（`electron/preload.ts`、`electron/ipc.ts`、`src/types/bridge.ts`、`src/lib/desktopBridge.ts`）：仅暴露 `window.chronolens` 白名单方法。
  - `app:info`：版本、运行时、SQLite 状态、表计数与数据目录；
  - `state:load` / `state:save` / `state:save-sync`：读取、异步保存与退出前同步刷新状态；
  - `search:query`：FTS5 trigram 全文搜索（少于 3 字自动 LIKE 兜底）；
  - `db:backup`：`VACUUM INTO` 生成带时间戳快照；
  - `export:save`：Markdown 复盘写入 `exports/` 并自动去重文件名；
  - `app:open-dir`：打开数据 / 备份 / 导出 / 附件 / 日志目录。
- **SQLite 本地底座**（`electron/db.ts`）：基于 Node 内置 `node:sqlite`，启用 WAL、外键与 `busy_timeout`；`schema_migrations` 版本化迁移（`initial_schema` 创建 `cases`、`slices`、`events`、`nodes`、`edges`、`settings` 与 FTS5 虚拟表 `search_fts`）；首次启动写入两套 Case 种子数据并增量补齐；保存时事务内整 Case 重写并同步重建搜索索引。
- **目录规范与日志**（`electron/paths.ts`、`electron/logger.ts`）：默认数据目录为 Electron `userData`（Windows：`%APPDATA%\ChronoLens`），支持 `CHRONOLENS_DATA_DIR` 覆盖；统一 `chronolens.db`（含 `-wal` / `-shm`）、`backups/`、`exports/`、`attachments/`、`logs/main.log`。
- **双通道存储与回退**（`src/App.tsx`）：桌面端优先经 IPC 读写 SQLite，120ms 防抖保存，`pagehide` / `beforeunload` 同步刷新；SQLite 加载或保存失败时自动回退 `localStorage` 并 Toast 提示；纯浏览器模式保持原 `localStorage` 行为。
- **本地数据面板**（`src/components/LocalDataModal.tsx`）：侧栏搜索按钮或 `Ctrl+K` 打开；展示 SQLite 版本 / WAL / FTS5 / 表计数 / 数据目录结构；支持全文搜索、点击搜索结果自动切换 Case 并选中定位画布节点或时间线事件、数据库备份、保存复盘与打开各目录。
- **桌面脚本与打包**（`scripts/`、`electron-builder.yml`、`package.json`）：`desktop:setup` / `desktop:dev` / `desktop:start` / `desktop:pack` / `desktop:dist` / `desktop:e2e`；Windows NSIS 配置（非一键安装、可选安装目录、桌面与开始菜单快捷方式）；Vite `base: './'` 以支持 `file://` 加载；`tsconfig` 纳入 `electron/` 类型检查。
- **文档与截图**：新增 `docs/screenshots/local-data.png`，README 更新到 v1.2.0 并补充桌面端、IPC、目录规范说明。
- **界面字号整体 +2px**：`src/` 下 9 个组件的 123 处 `text-[Npx]` 与 `src/index.css` 的 19 处 `font-size` 全部上调 2px（正文 13→15px、按钮 11.5→13.5px、标签 9–10px→11–12px 等）；同步将节点卡高度放宽为 `event 172 / hypothesis 178 / conclusion 174`，避免放大后的文字挤压与裁切。

### 验证

- `npm run build`：`tsc --noEmit` 与 Vite 生产构建通过。
- `npm run electron:build`：esbuild 打包 `dist-electron/main.cjs` 与 `preload.cjs` 通过。
- `npm run desktop:e2e`（真实启动 Electron 45.8.2，6 项全部通过、`main.log` 零 ERROR）：
  1. `desktop-bootstrap-from-sqlite`：`file://` 加载构建产物、`window.chronolens` 就绪、SQLite 3.54.1 / WAL / FTS5 ON、2 个 Case / 13 节点 / 12 连线、7 张表 + `search_fts`、`backups/exports/attachments/logs` 目录与 `-wal` / `-shm` 文件齐全；
  2. `local-data-modal-fts5-and-like-search`：面板展示 SQLite 3.54.1 / WAL / FTS5 / 目录规范；`数据库游标` 走 FTS5 命中 2 条、`游标` 走 LIKE 兜底 3 条；备份生成 13 节点快照；复盘写入 `exports/CH-2026-014-review.md`（2805 字符，含 Mermaid）；
  3. `ipc-save-persists-to-sqlite`：通过 UI 新建假设并编辑字段，校验 `nodes` 行、`settings`（`active_case_id` / `recording`）、`search_fts` 索引与 `loadState` 返回；
  4. `search-result-click-locates-node`：同 Case 搜索结果定位结论节点；跨 Case 搜索结果自动切换到 `CH-2026-009` 并选中假设卡；
  5. `graceful-close-and-flush`：关闭应用后 `main.log` 含 `SQLite ready` / `IPC handlers registered` / `SQLite closed` 且无错误，数据落盘；
  6. `relaunch-restores-sqlite-state`：重启后恢复 8 个画布节点 / 14 个总节点与 1 份备份。
- `electron-builder --dir` 打包通过并生成 `ChronoLens.exe` + `app.asar`；对打包后的 exe 冒烟启动：`packaged: true`、`file:///.../app.asar/dist/index.html`、WAL / FTS5 正常、13 个种子节点。
- 字号 +2px 后在 1440×900 与 1280×800 视口启动 Electron 实测主工作台、详情抽屉、本地数据面板与 Markdown 复盘预览：无页面横向溢出、节点文字完整；`npm run desktop:e2e` 6 项回归再次全部通过。

### 已知边界

- 真实系统级采集（窗口钩子、文件监听、剪贴板轮询、截图、OCR）仍未接入，时间线事件仍为内置 Mock Case；`attachments/` 仅预留目录。
- 保存策略为当前 Case 全量重写，数据规模增大后可改为增量更新。
- 全文搜索索引未覆盖时间切片（slices）；搜索结果只读展示，点击定位仅针对已有节点或时间线事件。
- 未配置应用图标与代码签名，打包默认使用 Electron 图标。

## [v1.1.0] - 2026-12-18

界面视觉改版：白色、扁平、低饱和、去光效。

### 变更

- **主视觉切换为白色扁平工作台**：白色画布与顶栏、暖灰分层面板、深灰文字；主强调色改为低饱和陶土色，显著降低蓝色、深灰 / 黑色与高亮饱和色的占比。
- **去除光效与渐变**：移除背景径向渐变、按钮与节点渐变、彩色 `box-shadow` 光晕、发光描边、毛玻璃 `backdrop-filter`；改用纯色块与 1px 描边表达层级、选中、联动与拖拽目标。
- **语义色低饱和化**：
  - 假设状态：已支持为鼠尾草绿、已反驳为砖红、待验证为赭石；
  - 连线关系：支持为灰绿实线、反驳为砖红虚线、导致为赭黄实线、下一步为暖灰点线；
  - 来源图标：窗口 / 剪贴板 / 文件 / 截图 / 日志 / 指标统一为低饱和配色。
- **组件细节重塑**：节点卡改为白底 + 左侧色条；时间切片、事件行、工具栏、提示条、标签胶囊、详情抽屉、弹窗、Toast 与 Markdown 预览全部改为浅色平面样式；代码预览块由深底改为浅底。
- **保留简单动画**：抽屉右滑淡入、弹窗与 Case 菜单淡入、Toast 上浮、录制圆点透明度呼吸、锚点悬停轻微缩放与常规颜色过渡；保留 `prefers-reduced-motion` 降级。
- **品牌与元信息**：重绘浅色扁平 `favicon.svg`，`theme-color` 更新为 `#ffffff`；重新生成 README 三张浅色界面截图。
- **文案精简（导航与提示）**：左上角副标题精简为「时光切面」；时间切片标题精简为「时间切片 5/8」（切片数 / 事件数），移除 `TIMELINE`、`slices`、`events` 等英文装饰文案；时间游标提示改为「拖动联动画布」；时间切片底部提示改为「拖动或点击「加入」画布」，右侧计数改为「N 游离」；移出证据节点提示改为「移出后仍保留时间线」。
- **抽屉标题与来源标签统一**：去掉 `Inspector ·` 前缀，依次精简为「EVIDENCE 时间线证据」「HYPOTHESIS 假设卡」「EVENT 时间线事件」「SELECT 已选择 N 个节点」；告警来源精简为「监控告警」，节点卡与详情抽屉直接显示来源标签；移除节点卡与详情抽屉中的事件 ID 提示（如 `ev-alert`），证据卡仅在有笔记时保留「笔记」标记。

### 验证

- `npm run build`：`tsc --noEmit` 与 Vite 生产构建通过。
- 本机 Chrome Headless 完成 10 组端到端回归检查，全部通过、控制台零报错：初始渲染、切片与游标联动、事件加入与原始日志、假设状态与字段编辑、新建假设与建连 / 改关系 / 删连线、事件拖入、节点拖拽与刷新持久化、滚轮缩放 / 中键平移 / 空格平移 / 框选、连线删除与 Markdown 复制、记录状态 / Case 切换 / 重置示例数据。

## [v1.0.0] - 2026-12-18

首个可运行的前端原型版本，完成 ChronoLens 主工作台的核心体验闭环。

### 新增

- **工程骨架**：React 19 + TypeScript 5.7 + Vite 6 + Tailwind CSS 4，启用严格类型检查与生产构建。
- **视觉系统**：深色本地取证工作台风格，包含节点卡分层、状态色、关系色、网格画布、抽屉与弹窗样式，并适配 `1280 / 1440 / 1920` 视口。
- **两套 Mock Case**：
  - `CH-2026-014` 订单查询偶发超时与内存爬升：5 个时间切片、8 个时间事件、7 个初始节点、7 条初始连线、4 个可加入画布的未入画布事件。
  - `CH-2026-009` 登录态刷新后偶发跳回登录页：4 个时间切片、5 个时间事件、6 个初始节点、5 条初始连线、2 个未入画布事件。
- **时间切片联动**：5–15 分钟切片、可拖动时间游标、点击切片定位；当前切片事件及相邻节点、关联连线高亮；支持事件一键加入或拖入画布。
- **推理画布**：节点拖拽、滚轮以指针为中心缩放、空格 / 中键 / 空白处平移、`Shift` 框选与工具栏框选、多选与删除。
- **节点与关系**：`event`、`hypothesis`、`conclusion` 三类节点；`supports`、`contradicts`、`causes`、`next` 四种有向关系；四向锚点拖拽建连与实时预览。
- **详情抽屉**：事件时间戳、来源类型、切片信息、摘要、可编辑笔记、可折叠原始日志与截图占位；假设状态三态切换；连线关系切换；多选批量删除。
- **Markdown 复盘**：生成结论卡、假设状态表、连线关系表、Mermaid 因果图与全部时间锚点；弹窗预览、一键复制（含降级方案）、下载 `.md`。
- **本地持久化**：使用 `localStorage`（键：`chronolens:v1:state`）保存节点位置、节点与连线增删改、假设状态、标题、摘要与笔记；提供二次确认的「重置示例数据」。
- **主页与截图**：重写项目 README，补充界面预览截图 `docs/screenshots/overview.png`、`inspector.png`、`export-preview.png`。

### 验证

- `npm run build`：`tsc --noEmit` 与 Vite 生产构建均通过。
- 本机 Chrome Headless 完成 13 项端到端交互检查，全部通过，控制台与页面零报错：
  - 初始渲染（7 节点 / 7 连线 / 5 切片）、切片点击与游标联动；
  - 事件一键加入与拖入画布、笔记继承、假设新建与字段编辑、状态切换；
  - 锚点拖拽建连、关系修改、连线按钮删除与 `Delete` 快捷键删除；
  - 节点拖拽、刷新后状态恢复、滚轮缩放、中键平移、空格平移、`Shift` 框选；
  - Markdown 预览内容校验、剪贴板复制、下载 `.md`；
  - 记录状态切换、Case 切换与示例数据重置。
- 额外检查 `1280×800`、`1440×900`、`1920×1080` 视口，无页面横向溢出，顶部栏与抽屉布局正常。

### 修复与体验优化

- 将画布容器由 `overflow: hidden` 改为 `overflow: clip`，避免键盘聚焦或辅助工具滚动隐藏工具栏时导致画布内容与工具栏错位。
- 调整三类节点高度并禁止内容区被 flex 压缩，修复两行标题与摘要时文字被挤压、重叠的问题。
- 新建假设卡改为环形扩展网格搜索空闲落点，避免拥挤画布上节点重叠；落点超出安全视区时自动平移显示。
- 选中节点或连线后自动做最小幅度画布平移，避免被右侧详情抽屉遮挡。
- 时间游标读数改为向下取整到分钟，与事件时间戳显示保持一致。
- `Space` 平移在按钮聚焦时同样可用；在输入框 / 文本域中仍保持正常输入，`Delete` 快捷键不会误删正在编辑的内容。

### 已知边界

- 仅前端原型：不包含 Rust/Tauri 后端、系统级钩子、文件系统监听、剪贴板轮询、OCR 推理与 SQLite 迁移脚本。
- 不包含多用户账号、云同步、复杂设置页与过度动画。
- 截图占位块仅保留占位信息，不加载真实截图；所有事件内容均为内置 Mock 数据。

### 后续计划

- [ ] 接入 Tauri 桌面壳与本地采集模块（窗口 / 文件 / 剪贴板 / 截图）
- [ ] 使用 SQLite 替换浏览器 `localStorage` 持久化
- [ ] 接入 OCR 文本提取，并支持真实截图附件预览
- [ ] 支持复盘模板、导出格式扩展与更多示例 Case
- [ ] 完善键盘可达性与自动化测试脚本
