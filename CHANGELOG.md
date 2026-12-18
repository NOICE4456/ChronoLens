# 开发日志 / CHANGELOG

记录 ChronoLens 的重要变更、验证结果与后续计划。版本号遵循语义化版本，格式参考 Keep a Changelog。

## [v1.3.0] - 2026-12-18

采集管线与隐私网关：低打扰采集、黑名单 + 正则脱敏、环形缓冲批量落库、托盘控制与物理删除。

### 新增

- **采集器**（`electron/collector/`）：
  - `clipboard.ts`：主进程轮询 `clipboard.readText()`（Electron 45 异步 API），900ms 间隔、400ms 尾沿防抖、启动 / 恢复时以当前剪贴板为基线；超过 20,000 字直接丢弃、落库截断 4,000 字（标题标注「已截断」）。
  - `files.ts`：白名单目录 `fs.watch` 递归监听（Windows / macOS，Linux 退回顶层），同一路径 1,200ms 防抖合并；仅采集路径 / 动作 / 大小 / mtime，不读取文件内容；忽略 `node_modules`、`.git`、`dist`、`dist-electron`、`release*`、`.vite`、`__pycache__`、`*.log`、`*.tmp`、`*.swp`、`*.lock`、`*-wal` 等噪声；应用数据目录永不监听且拒绝加入白名单。
  - `activeWindow.ts`：Windows 常驻 PowerShell（`-EncodedCommand` + P/Invoke `user32` 读取前台窗口进程名 / 标题 / PID，1.5s 间隔输出 JSON 行，退出自动重连）；macOS 使用 `osascript`；Linux 使用 `xdotool` + `/proc/<pid>/comm`；不可用时优雅降级不阻塞主流程。
  - `service.ts`：活跃窗口连续两次轮询一致才落库（过滤 Alt+Tab 过渡窗口），首次快照延迟约 3s；手动书签全局快捷键 `CommandOrControl+Shift+B`，写入当前活跃窗口与脱敏后的剪贴板摘要并立即落盘。
- **隐私网关**（`privacy.ts`、`gateway.ts`、`ringBuffer.ts`）：
  - 黑名单：默认 14 类密码管理器 / 凭据管理进程（KeePass / KeePassXC / 1Password / Bitwarden / LastPass / Dashlane / Enpass / RoboForm / Keeper / NordPass / ProtonPass / Authenticator 等）+ 自定义进程配置；无痕 / 隐身 / InPrivate / Incognito / Private Browsing 窗口标题；`.env*`、`.npmrc`、`id_rsa`、`credentials*`、`secrets*`、`*.pem`、`*.key`、`*.p12`、`cookies.sqlite` 等敏感文件名。
  - 正则脱敏：Bearer Token、JWT、`sk-/pk-/rk-` Key、GitHub / Slack Token、AWS Access Key、Google API Key、URL 内嵌密码、查询参数 Token、`password/token/secret/api_key/... = value` 凭据、PEM 私钥块；仅保存 `[已脱敏]` 占位与命中计数。
  - 去重与限流：12 秒指纹去重；来源滑窗限额（文件 45/分钟、剪贴板 30/分钟、窗口 120/分钟、书签 30/分钟）。
  - 内存环形缓冲（容量 400，`RingBuffer` 固定数组实现）→ 每 1.5 秒或满 24 条经 `LocalDatabase.insertCaptures()` 单事务批量写入；失败重新入队 2 秒后重试。
- **SQLite v2 迁移 `capture_pipeline`**：新增 `captures` 表（`id / created_at / kind / source_label / title / detail / meta_json / redactions` 与时间、类型索引），`getAppInfo().counts.captures`；配置持久化于 `settings.collector_config_v1`；连接开启 `PRAGMA secure_delete = ON`。
- **物理删除最近 1 小时**：丢弃环形缓冲中最近 1 小时记录 → `DELETE FROM captures WHERE created_at >= cutoff` → `PRAGMA wal_checkpoint(TRUNCATE)` → `VACUUM`，被删记录的字节不再残留于 `chronolens.db` / `-wal`；更早记录保留。
- **暂停 / 恢复**：`pause(30|60)` 同步停止剪贴板轮询、目录监听、活跃窗口提供者并注销书签快捷键，随后把暂停前缓冲同步落盘；`pausedUntil` 持久化，到点自动恢复；暂停期间任何来源均不产生记录，恢复后剪贴板重新取基线不补采。
- **系统托盘**（`electron/tray.ts` + `electron/assets/tray-icon.png` / `tray-paused.png`）：状态行（正在采集 / 已暂停至 HH:mm / 最近 1 小时条数）、恢复采集、暂停 30 / 60 分钟、白名单目录（添加… / 每个目录的打开 / 移出）、手动书签、一键物理删除最近 1 小时、显示 / 隐藏主窗口、退出；工具提示与图标随暂停状态切换；主窗口关闭默认隐藏到托盘继续采集（`CHRONOLENS_CLOSE_TO_TRAY=0` 可关闭该行为）。
- **IPC / preload / 类型**：新增 `collector:status / pause / resume / add-dir / remove-dir / list-captures / delete-last-hour / bookmark` 通道与 `window.chronolens` 对应方法、`src/types/capture.ts`；`scripts/build-electron.mjs` 自动复制托盘资源到 `dist-electron/assets`。
- **本地数据面板**：新增「采集管线与隐私网关」区域：状态与最近 1 小时计数、暂停 30 / 60 分钟、恢复、书签按钮、白名单目录列表（添加 / 移除）、最近 20 条采集记录（类型标签、时间、脱敏计数、标题、摘要）、物理删除最近 1 小时；表计数网格新增「采集」。
- **测试与文档**：新增 `scripts/collector-unit.mjs`（`npm run collector:test`）与 `desktop:e2e` 串联；README 更新到 v1.3.0 并新增采集管线章节与 `docs/screenshots/collector.png`。

### 修复

- `DirectoryWatcher.stop()` 原先永久标记实例已销毁，导致「暂停 → 恢复」后再添加白名单目录不会重新监听；现由 `syncDirs()` 重新激活。
- Electron 45 `clipboard.readText()` 为异步 Promise，剪贴板采集器与书签采集均改为异步读写并防重入。

### 验证

- `npm run build`（`tsc --noEmit` + Vite）与 `npm run electron:build`（esbuild，含托盘资源复制）通过。
- `npm run collector:test`：**5/5 通过** —— 密码管理器 / 隐身窗口 / 自定义进程 / 敏感文件识别、10 类 Token / Key / 凭据脱敏且不误伤普通文本、环形缓冲容量与删除、网关黑名单拦截 + 暂停 + 去重 + 批量 flush、45 条/分钟文件限流（60 条中接受 45 / 拒绝 15）。
- `npm run desktop:e2e`：**10/10 通过**（`main.log` 无 ERROR）：
  1. 既有 6 项（SQLite 初始化 / FTS5 & LIKE 搜索 / 备份 / 导出 / IPC 保存 / 搜索定位 / 重启恢复）全部保持通过；
  2. `collector-status-tray-and-panel-ui`：托盘创建、快捷键 `Ctrl+Shift+B` 注册成功、面板状态展示、面板按钮暂停 30 分钟 → 恢复；
  3. `clipboard-debounce-redaction-pause`：50ms 内连续复制 5 次仅落库 1 条（最终内容）、4 处 Token / 密码全部脱敏、25,000 字被忽略、5,000 字截断到 4,001 字、暂停返回瞬间即无新写入、暂停期间复制不落库、恢复后继续采集；
  4. `whitelist-file-watcher-and-sensitive-filter`：白名单目录生效、同一文件快速写 3 次防抖为 1 条、`a/b/c` 各自记录、`.env` / `secrets.json` / `node_modules` 全部过滤、不保存文件内容、移除目录后不再监听、应用数据目录被拒绝加入；
  5. `bookmark-and-physical-delete-last-hour`：书签落库；物理删除最近 1 小时（删除 11/12 条）后仅保留 2 小时前旧记录，`chronolens.db` 与 `-wal` 字节中检索不到被删标记；重启后剩余采集记录仍为 1 条。
- 20 秒空闲挂机观察：仅产生 1 条首次稳定活跃窗口事件（无重复窗口 / 剪贴板 / 文件噪声），`main.log` 约 1.5KB。
- `electron-builder --dir` 打包通过（含 `dist-electron/assets/tray-*.png`）；打包后的 `ChronoLens.exe` 冒烟：`packaged: true`、托盘创建成功、采集器启动、剪贴板 `password=[已脱敏]` 落库、迁移记录 `initial_schema` + `capture_pipeline`。

### 已知边界

- 活跃窗口采集在 Windows 通过常驻 PowerShell 实现（1.5s 轮询、双帧稳定确认），非原生插件；Linux 依赖 `xdotool`，不可用时自动降级。
- 采集记录独立存于 `captures` 表，尚未并入时间线画布与 FTS 搜索索引；自定义进程黑名单 / 脱敏规则目前通过配置读取，暂无图形化编辑页。
- 托盘菜单为 Electron 原生菜单，自动化测试通过同一 `CollectorService` 方法与面板按钮验证，未做原生菜单点击自动化。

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
