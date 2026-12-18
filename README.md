<div align="center">

# ChronoLens · 时光切面

**本地优先的数字足迹与推理线索板**

把一天里的窗口、文件、截图与灵感碎片，切成可回溯的时间切片；再用证据、假设与结论，把「问题是怎么被一步步解决的」还原成一张清晰的因果图。

[![React](https://img.shields.io/badge/React-19-149ECA?style=flat-square&logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-6-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vite.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Stage](https://img.shields.io/badge/Stage-v1_Frontend_Prototype-0EA5E9?style=flat-square)](#v1-边界与后续计划)
[![Storage](https://img.shields.io/badge/Storage-localStorage-475569?style=flat-square)](#数据与持久化)

[项目简介](#项目简介) · [界面预览](#界面预览) · [核心能力](#核心能力) · [交互速查](#交互速查) · [快速开始](#快速开始) · [更新日志](CHANGELOG.md)

</div>

<a href="docs/screenshots/overview.png">
  <img src="docs/screenshots/overview.png" alt="ChronoLens v1 主工作台：时间切片、推理画布与有向证据链" width="100%">
</a>

<p align="center"><sub>主工作台 · 订单查询偶发超时与内存爬升（CH-2026-014）</sub></p>

## 项目简介

ChronoLens（时光切面）不是又一个番茄钟或笔记软件，而是一块**完全本地优先的「个人数字线索板」**：

- **时间线**：把当天打开的本地文件、窗口切换、剪贴板、截图与指标，按 5–15 分钟聚合为时间切片；
- **空间关联**：把碎片拖进画布，用有向连线串起证据、假设与结论；
- **回溯复盘**：拖动时间游标定位关键瞬间，一键导出带时间锚点、关系表与 Mermaid 因果图的 Markdown 复盘。

> [!NOTE]
> 当前仓库是 **ChronoLens v1 前端原型**：只实现前端核心体验与可交互的 Mock 数据，暂未接入 Rust/Tauri 后端、真实系统监听、OCR 或数据库。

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

## 核心能力

| 能力 | 说明 |
| --- | --- |
| 时间切片 × 画布联动 | 点击切片或拖动时间游标，高亮当前切片事件及画布中的证据、相邻节点与连线；未入画布的事件可拖入或一键加入。 |
| 推理画布 | 节点拖拽、滚轮缩放、空格/中键平移、`Shift` 框选、多选删除；四向锚点拖出带箭头的有向连线。 |
| 假设驱动 | 一键新建假设卡，在「待验证 / 已支持 / 已反驳」间切换；证据、假设、结论三类卡片语义清晰。 |
| 四种关系语义 | `supports` 支持、`contradicts` 反驳、`causes` 导致、`next` 下一步，各自拥有独立的颜色与线型。 |
| 详情抽屉 | 展示时间戳、来源类型、摘要、可编辑笔记，以及折叠的原始日志与截图占位块；支持直接修改节点字段与连线关系。 |
| Markdown 复盘 | 生成结论卡、假设状态表、连线关系表、Mermaid 因果图与全部时间锚点，支持预览、复制与下载。 |
| 本地持久化 | 节点位置、连线、标题、摘要、假设状态与笔记自动保存到 `localStorage`；提供带确认的「重置示例数据」。 |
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
| 关闭抽屉 / 弹窗 | `Esc` 或点击关闭按钮 |
| 编辑与状态 | 在右侧详情抽屉中修改标题、摘要、笔记与假设状态，自动保存到浏览器 |

## 内置示例 Case

| Case | 场景 | 时间切片 | 初始节点 | 初始连线 | 时间事件 | 初始未入画布 |
| --- | --- | --- | --- | --- | --- | --- |
| `CH-2026-014` 订单查询偶发超时与内存爬升 | 生产排障：P99 飙升 + 堆内存上涨，从告警到热修复 | 5 | 7（4 证据 + 2 假设 + 1 结论） | 7 | 8 | 4 |
| `CH-2026-009` 登录态刷新后偶发跳回登录页 | 预发排障：排除 Cookie 假设，定位多标签页并发刷新竞争 | 4 | 6（3 证据 + 2 假设 + 1 结论） | 5 | 5 | 2 |

主 Case 的初始因果链：

`告警触发 → 导出放量 / 并发化改动 → 游标泄漏假设（已支持） / 网关限流假设（已反驳） → 结论`

堆快照、网关指标、热修复与恢复确认 4 个事件保留在时间线中，等待拖入画布后继续扩展证据链。

## 快速开始

**环境要求**：Node.js 18 及以上（推荐 20+）。

```bash
git clone https://github.com/NOICE4456/ChronoLens.git
cd ChronoLens
npm install
npm run dev
```

打开终端提示的本地地址（默认 `http://localhost:5173`）即可开始体验。

| 命令 | 作用 |
| --- | --- |
| `npm run dev` | 启动 Vite 开发服务器 |
| `npm run build` | 执行 `tsc --noEmit` 类型检查并构建生产产物到 `dist/` |
| `npm run preview` | 本地预览生产构建 |

> [!TIP]
> 首次打开会自动载入内置 Mock Case。如果之前改动过内容，点击顶部栏最右侧的重置按钮并确认，即可恢复当前 Case 的示例数据。

## 技术栈

| 层次 | 选型 |
| --- | --- |
| 框架 | React 19 + TypeScript 5.7 |
| 构建工具 | Vite 6 |
| 样式 | Tailwind CSS 4 + 原生 CSS 变量，白色扁平低饱和主题 |
| 图标 | lucide-react |
| 画布 | 原生 DOM + SVG（无重型图编辑依赖） |
| 状态与持久化 | React 状态 + 浏览器 `localStorage` |

## 项目结构

```text
ChronoLens/
├─ docs/screenshots/           # README 界面截图
├─ public/favicon.svg
├─ src/
│  ├─ types/chronolens.ts      # 核心 TypeScript 数据模型
│  ├─ data/mockCases.ts        # 两套内置 Mock Case 与种子画布
│  ├─ lib/
│  │  ├─ constants.ts          # 节点尺寸、状态、关系与来源元数据
│  │  ├─ geometry.ts           # 锚点、贝塞尔曲线与空闲落点搜索
│  │  ├─ markdown.ts           # Markdown 复盘生成器
│  │  ├─ storage.ts            # localStorage 读写与基础校验
│  │  ├─ time.ts               # 时间游标与切片时间格式
│  │  └─ clipboard.ts          # 复制 / 下载降级工具
│  ├─ components/
│  │  ├─ TopBar.tsx            # Case 切换、记录状态、新建与导出入口
│  │  ├─ TimelineSidebar.tsx   # 时间游标与时间切片列表
│  │  ├─ Canvas.tsx            # 缩放、平移、拖拽、框选与拖放
│  │  ├─ NodeCard.tsx          # 证据 / 假设 / 结论三类节点卡
│  │  ├─ EdgeLayer.tsx         # 有向连线、箭头与关系标签
│  │  ├─ Inspector.tsx         # 右侧详情抽屉
│  │  ├─ ExportModal.tsx       # Markdown 复盘预览、复制与下载
│  │  └─ Modal / ResetModal / Toasts / SourceIcon
│  ├─ App.tsx                  # 状态编排、时间线联动与快捷键
│  ├─ index.css                # 主题、节点、抽屉与响应式样式
│  └─ main.tsx
├─ CHANGELOG.md                # 开发日志与版本变更
└─ README.md
```

## 数据与持久化

- 存储键：`chronolens:v1:state`，数据只保存在当前浏览器本地，不会上传到任何服务器。
- 保存内容：当前 Case、`Mock Recording / Paused` UI 状态、每个 Case 的节点坐标、节点字段、假设状态、连线关系与未入画布事件笔记。
- 刷新页面后自动恢复上次编辑结果；点击「重置示例数据」会清空当前 Case 的改动并重新写入种子数据（不影响其他 Case）。

## v1 边界与后续计划

| 类别 | 内容 |
| --- | --- |
| v1 已实现 | 前端主流程、两套 Mock Case、时间切片联动、画布交互、详情抽屉、Markdown 复盘导出、`localStorage` 持久化与示例重置 |
| v1 明确不包含 | Rust/Tauri 后端、系统级钩子、文件系统监听、剪贴板轮询、OCR 推理、SQLite 迁移、多用户账号、云同步、复杂设置页 |
| 后续计划（尚未实现） | Tauri 桌面壳与真实本地采集、SQLite 持久化、OCR 文本提取、复盘模板扩展、导出增强 |

## 更新日志

完整开发日志与验证记录见 [CHANGELOG.md](CHANGELOG.md)。

### v1.1.0 · 2026-12-18

- 界面切换为白色扁平主题：暖白底、中性灰文字与低饱和陶土色强调，减少蓝色、深色与高亮色。
- 移除渐变、彩色光晕、发光阴影与毛玻璃效果，仅保留轻量的抽屉 / 弹窗 / 提示进入动画与录制圆点呼吸。
- 精简界面文案：品牌副标题「时光切面」、时间切片「5/8」、「监控告警」、切片底部「拖动或点击「加入」画布 / N 游离」、游标提示「拖动联动画布」。
- 统一抽屉标题并移除 `Inspector ·` 前缀：`EVIDENCE 时间线证据`、`HYPOTHESIS 假设卡`、`EVENT 时间线事件`、`SELECT 已选择 N 个节点`；移除事件 ID 提示，来源标签直接展示。
- 重新生成 `overview`、`inspector`、`export-preview` 三张浅色界面截图，并同步更新 [CHANGELOG.md](CHANGELOG.md)。

### v1.0.0 · 2026-12-18

- 完成 React + TypeScript + Vite + Tailwind CSS 工作台骨架与深色本地取证板视觉系统。
- 实现时间切片联动、原生画布交互、四向锚点有向连线、详情抽屉、Markdown 复盘与本地持久化。
- 内置「订单查询偶发超时与内存爬升」与「登录态刷新后偶发跳回登录页」两套 Mock Case。
- 通过类型检查、生产构建与 13 项端到端交互验证。

<div align="center">

**ChronoLens · 时光切面**

把碎片放回时间，把推理留在画布。

</div>
