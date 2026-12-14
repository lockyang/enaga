# Enaga 工程规范（SPEC）

> **文档状态**：定稿（Spec-First）
> **适用仓库**：`enaga`
> **基线运行环境**：Node `v24.x` · `pnpm 12.x` · Vite + React 19 + TypeScript（Go 原生编译器 `tsgo`）· Cloudflare Workers

---

## 0. 项目概览与架构决策总表（Decision Log）

本项目（**Enaga**）旨在打造一个**Local-First（本地离线优先）+ 零第三方付费后端数据库 + Google Drive 个人云主存储**的跨端待办与时间管理工具，同时覆盖 **macOS 桌面端** 与 **iOS（iPhone / iPad）**。

经过 8 轮架构对齐，以下关键决策已全部锁定：

| 维度 | 决策项 | 最终选定方案 | 核心取舍与边界 |
| :--- | :--- | :--- | :--- |
| **1. 产品设计** | 交付形态与系统能力 | **全端 PWA**（macOS 独立 PWA + iOS 添加到主屏幕） | 单代码库免苹果开发者年费与签名维护；以应用内倒计时/到期角标为主，**不做** iOS 原生桌面小组件与桌宠；代码抽象预留 Notification 边界以便未来扩展 Web Push / Tauri 壳 |
| **1. 产品设计** | 功能节奏切分 | **MVP 打透核心任务闭环；V2 交付四大扩展视图** | MVP 交付智能清单、自定义清单/文件夹、子任务、标签、4 级优先级、RRULE 重复任务、中英文自然语言解析、全局搜索与 Google Drive 同步；V2 增量交付四象限、日历、番茄专注与习惯打卡（Schema 一期预留） |
| **1. 产品设计** | 交互与信息密度 | **极简高密度紧凑流** | 雾霾蓝 `#3F74B8` + 浅/深色主题 + 四色优先级复选框；桌面端三栏布局 + 快捷键；iOS 底部 Tab + 右下悬浮 FAB + **防边缘冲突（>24px）左滑快捷改期/删除**，单屏 9–11 条高密度排布 |
| **2. 技术架构** | 前端栈与本地引擎 | **Vite + React 19 + TS + Tailwind + Radix UI + Dexie.js (IndexedDB)** | 零 WASM 首屏包袱，无需 COOP/COEP（避免破坏 OAuth）；支持复合索引与离线事务落盘（<5ms UI 响应），再异步与 Google Drive 双向同步 |
| **2. 技术架构** | 鉴权与跨端部署 | **Cloudflare Workers 一体托管**（Static Assets + 无状态 OAuth Refresh Proxy） | 同域 HTTPS 解决 iOS Safari ITP 导致的每小时重登录痛点；Refresh Token 经 AES-256-GCM 加密存入 HttpOnly Cookie，**云端零数据库**；保留 `AuthProvider` 接口支持本地/E2E Mock |
| **3. 数据同步** | Google Drive 存储结构 | **`drive.file` 可见专属文件夹 `Enaga/`** | 拆分为 `state-active.json`（活跃任务+近 90 天已完成+清单/标签/配置）、`archive-YYYY.json`（历史年度归档）、`backups/backup-YYYY-MM-DD.json`（近 7 天滚动快照），兼顾透明可控与长期不膨胀 |
| **3. 数据同步** | 冲突合并策略 | **核心字段级 LWW + Tombstone 软删除 + 备注冲突恢复箱** | 按字段级 `fieldClock` + `deviceId` 确定性裁决，解决双端离线修改同一任务不同属性时的覆盖丢失；`deletedAt` 保留 30 天防复活；排序用 Fractional Indexing；备注并发覆盖保留冲突副本到本地恢复箱；Drive `headRevisionId` 乐观锁重试 |
| **4. 质量闭环** | 工具链与测试门禁 | **oxfmt + oxlint + `tsgo`（Go 版 TS）+ Vitest + Playwright + 代码体量门禁 + 真机清单** | 统一 `pnpm verify` 门禁：`oxfmt --check` → `oxlint`（含 `src/**` 与 `worker/**` 单文件 ≤ 500 行、单函数 ≤ 100 行硬门禁）→ 轻量体量兜底脚本 → `tsgo --noEmit` → `vitest run` → `playwright test`（Desktop + iOS 视口含双端离线 Mock Drive 同步）→ `vite build` → `wrangler deploy --dry-run` |

---

## 1. 维度一：产品设计规范（Product Design）

### 1.1 交付形态与 PWA 运行边界

- **macOS 桌面端**：通过 Chrome / Edge / Arc / Safari「添加到程序坞」安装为独立窗口 PWA；支持标准窗口标题栏适配、全键盘快捷键导航、`⌘K` 全局快速搜索与多窗口单 Tab 独占锁提示（防同浏览器多 Tab 写冲突）。
- **iOS（iPhone / iPad）**：通过 Safari「添加到主屏幕」以 `display: standalone` 模式运行：
  - 视口锁定：`viewport-fit=cover`，适配 `env(safe-area-inset-top)` 与 `env(safe-area-inset-bottom)`；使用 `100dvh` 避免 Safari 地址栏/工具栏遮挡。
  - 软键盘适配：Quick Add Sheet 监听 `window.visualViewport` 动态贴合软键盘顶部，确保自然语言解析标签条与日期/清单快捷按钮始终可见。
  - 离线启动保障：Workbox Precache 缓存全部静态资源（HTML/JS/CSS/字体/图标），飞行模式下冷启动可在 <300ms 内进入可交互状态。
- **提醒与定时边界**：
  - 应用内前景提醒：支持到期红字高亮、今天/逾期徽标计数、`NotificationProvider` 接口抽象（桌面端在线开启浏览器 Notification 权限时可触发前景/Service Worker 提示，番茄倒计时采用 `startedAt + durationMs` 时间戳校准，切后台恢复自动补齐）。
  - 明确不纳入范围：iOS 原生桌面 Widget、锁屏 Live Activities、macOS 桌面悬浮桌宠与第三方云推送服务。

### 1.2 功能范围划分：MVP（一期） vs V2（二期）

#### MVP（一期）——核心任务与多端同步闭环
1. **智能清单（Smart Lists）**
   - **收集箱（Inbox）**：未分配自定义清单的任务。
   - **今天（Today）**：`dueDate <= 今天结束` 且未完成的任务，顶部独立折叠分组显示「已过期（Overdue）」，支持一键「顺延到今天」。
   - **最近 7 天（Next 7 Days）**：按日期分组（今天、明天、周X……）展示未来 7 天待办。
   - **全部（All）**：按清单或时间分组查看全部活跃未完成任务。
   - **已完成（Completed）**：按完成日期倒序展示近 90 天已完成任务（支持加载 `archive-YYYY.json` 历史归档）。
   - **垃圾桶（Trash）**：展示 `deletedAt != null` 的软删除任务，支持「恢复」或「彻底清除」（超过 30 天自动清理 Tombstone）。
2. **自定义清单、文件夹与标签**
   - 自定义清单：名称、主题色板、图标、默认排序方式（手动拖拽 / 截止时间 / 优先级 / 标题）、清单归档与删除。
   - 清单文件夹（Folder）：折叠分组承载多个清单，支持文件夹与清单重排序。
   - 多标签（Tags）：支持 `#标签` 创建、颜色标记、侧边栏标签筛选视图、任务多标签绑定。
3. **任务核心能力**
   - 标题（Title）与 Markdown/纯文本备注（Content）。
   - 四级优先级：`无 (0)` / `低 (1, 蓝)` / `中 (2, 黄)` / `高 (3, 红)`，直接映射至复选框边框色与任务条视觉权重。
   - 时间属性：`startDate`、`dueDate`、`dueTime`、`isAllDay`、`timeZone` 与相对时间展示（如「今天 15:00」「逾期 2 天」）。
   - 置顶（`isPinned`）与跨任务手动拖拽排序（Fractional Indexing）。
   - **子任务清单（Subtasks）**：单任务内无限/多条子任务勾选、拖拽排序与进度统计（如 `2/5`）。
   - **重复任务（RRULE）**：支持每天、每周（指定星期几）、每月（按日号或最后一天，妥善处理 29/30/31 号月末边界）、每年、自定义间隔，并支持「**按截止时间重复**」与「**按完成时间顺延重复**」两种语义；勾选完成当前周期后自动生成/推进下一周期实例。
4. **中英文自然语言快捷输入（NLP Quick-Add）**
   - 输入框实时识别高亮为可点击移除的解析芯片（Chip），支持用户随时点 `×` 取消某项识别（如只想把“明天”当普通字面文本）：
     - 日期：`今天` / `明天` / `后天` / `下周一` / `周五` / `12月25日` / `tomorrow` / `next fri` / `in 3 days`
     - 时间：`15:00` / `下午3点半` / `晚上8点` / `3pm`
     - 优先级：`!高` / `!中` / `!低` / `!1`..`!3` / `!!`
     - 标签：`#工作` / `#买菜`（支持输入时模糊匹配补全）
     - 清单：`~清单名`（输入时模糊匹配补全）
     - 重复：`每天` / `每周一` / `每月15号` / `每个工作日` / `every day` / `every weekday`
5. **全局搜索（`⌘K` / 移动搜索 Tab）**
   - 瞬时检索本地 IndexedDB 中所有活跃任务的标题、备注、子任务标题、标签名与清单名；支持按状态/优先级/标签快速过滤。
6. **同步控制、冲突恢复与备份中心**
   - 状态指示器（已同步 / 同步中 / 离线待上传 N 条 / 异常需重连）。
   - Google Drive 一键授权、手动立即同步、同步日志查看、本地 JSON 导入/导出（全量备份/还原）、Drive 历史滚动快照列表与一键恢复、**备注文本冲突恢复箱**。

#### V2（二期）——四大高阶效率视图（Schema 一期预留）
1. **四象限（Eisenhower Matrix）**：按「重要（高/中优先级）× 紧急（今天/已过期/近 2 天）」自动归入 4 个象限支持跨象限拖拽自动改写优先级与截止日期；支持自定义筛选配置。
2. **日历视图（Calendar）**：月视图、周时间轴（含全天区 + 跨小时时段条拖拽改期与缩放时长）、日视图与未排期侧栏拖入排期。
3. **番茄专注（Pomodoro Focus）**：关联具体任务的 25/5 分钟正计时与倒计时、自定义时长、白噪音（可选前端 Web Audio 合成）、断网/切后台时间戳精准恢复、专注历史记录与每日/每周统计。
4. **习惯打卡（Habits）**：独立习惯实体（图标、频率、目标天数、提醒点）、每日一键打卡与备注、连续打卡天数（Streak）与月度/年度打卡热力图。

### 1.3 桌面端与 iOS 视觉及交互规范

> **完整视觉与动效 Token 规范**：色值对照、12 色预设色板、`src/styles/tokens.css` 基准、时长/缓动曲线及 12 项核心交互动效参数，详见 [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md)。

#### 视觉设计语言（极简精密美学 + 高密度生产力）
- **双舞台核心色板**：
  - 唯一主强调色（雾霾蓝 → 柔雾蓝）：Light `#3F74B8` / `#60A5FA`；Dark `#689EE3` / `#93C5FD`（严禁紫蓝渐变、霓虹外发光与大面积廉价 `backdrop-filter` 磨砂）
  - 优先级色（仅用于复选框与徽标，禁止整行铺彩）：高 `#E5484D`（红）、中 `#F59E0B`（琥珀）、低 `#3F74B8`（雾霾蓝）、无 `#9CA3AF`（灰）
  - 浅色舞台：侧栏冷白 `#F8F9FB` / 主列表 `#FFFFFF` / 分割线 `#EAECEF` / 主文本 `#111318` / 次文本 `#5B6270`
  - 深色舞台：侧栏深黑 `#050608` / 主列表 `#0B0D12` / 详情面板 `#11141B` / 浮层 `#171B24`（双层冷色透射影 + 光学内高光） / 主文本 `#F2F4F8` / 次文本 `#9AA2B1`
- **信息密度规范**：
  - 桌面端单条任务行高 `40px–44px`，紧凑无多余阴影；单屏可直观浏览 14–18 条任务。
  - iOS 端单条任务行高 `48px–52px`（满足 `>=44pt` 触控热区同时保持紧凑），单屏可展示 **9–11 条** 任务。

#### 响应式三断点布局
1. **桌面端（`>= 1024px`）经典三栏**：
   - **左栏（`240px–260px`，可折叠）**：用户同步头像/状态、智能清单（含实时未完成角标）、自定义文件夹与清单树、标签区、底部 V2 入口与设置入口。
   - **中栏（`flex-1`, `min-width: 360px`）**：视图标题、快速创建栏（内嵌 NLP 实时解析芯片）、分组任务流（按日期/清单/优先级分组折叠）、完成动画（打勾微反馈 + 短暂延迟移入已完成区）。
   - **右栏（`340px–420px`，选中任务展开，支持窄屏抽屉化）**：复选框 + 优先级下拉 + 日期/重复选择器、可编辑标题、Markdown/纯文本备注区、子任务列表、标签/清单选择器、底部创建时间与软删除操作。
2. **平板端（`768px–1023px`）**：左栏收起为可滑动侧抽屉，中栏列表 + 右侧详情浮层/分栏。
3. **iOS 移动端（`< 768px`）单手交互规范**：
   - **顶部极简栏**：左上角清单抽屉按钮 + 当前视图标题 + 右上同步小图标与排序/视图菜单。
   - **底部固定 Tab 栏**（适配 `safe-area-inset-bottom`）：
     - MVP：`今天` | `清单` | `搜索` | `设置`
     - V2 平滑演进为：`任务` | `日历` | `番茄` | `习惯`（清单树保留在左上角抽屉及任务页顶部切换）。
   - **右下角悬浮 FAB（`+`）**：大拇指热区内一键呼出贴合软键盘顶部的 Quick Add Sheet。
   - **列表行左滑手势规范（防边缘冲突）**：
     - 仅当 `touchStart.clientX` 处于 `[24px, window.innerWidth - 24px]` 区间时才激活横向手势识别，彻底避开 iOS Safari 系统左边缘右滑返回与右边缘手势。
     - 横向位移超过 `12px` 且 `|dx| > 1.5 * |dy|` 时锁定横向滑动，避免纵向滚动误触。
     - 短左滑展开操作按钮：「今天/明天改期（蓝色）」与「移入垃圾桶（红色）」。
   - **任务详情**：点击任务行从底部/右侧滑入全高或半高 Sheet，支持手势下滑关闭（自动保存字段变更）。

#### 桌面端高频快捷键
| 快捷键 | 动作 | 作用域 |
| :--- | :--- | :--- |
| `N` / `Q` | 聚焦快速新增任务输入框 | 全局（非输入状态） |
| `⌘K` / `Ctrl+K` | 打开全局快速搜索与跳转弹窗 | 全局 |
| `↑` / `↓` 或 `J` / `K` | 上下切换选中任务 | 任务列表 |
| `Space` / `X` | 勾选/取消完成当前选中任务 | 任务列表 |
| `1` / `2` / `3` / `0` | 快速设置高/中/低/无优先级 | 选中任务 |
| `T` / `M` | 快速设为今天 / 明天截止 | 选中任务 |
| `Backspace` / `Delete` | 将选中任务移入垃圾桶 | 选中任务 |
| `⌘,` / `Ctrl+,` | 打开设置与同步中心 | 全局 |
| `Esc` | 关闭浮层/弹窗或取消当前选中 | 全局 |

---

## 2. 维度二：技术选型与系统架构（Tech Stack & Architecture）

### 2.1 技术栈清单

| 层次 | 选型 | 说明 |
| :--- | :--- | :--- |
| **包管理与运行时** | `pnpm 12.x` + Node `24.x` | 开启 `strict` 工作区依赖校验 |
| **核心框架** | Vite 6 + React 19 + TypeScript | 纯 SPA + PWA 架构，零 SSR 运行时依赖 |
| **类型检查** | **Go 版 TypeScript（`@typescript/native-preview` / `tsgo`）** | 全量 `tsgo --noEmit` 检查，提供亚秒级全仓类型校验 |
| **代码检查与格式化** | **Oxlint (`oxlint`) + Oxfmt (`oxfmt`)** | 极速 Rust 工具链统一格式化与 Lint 规则，取代 ESLint + Prettier |
| **样式与组件基座** | Tailwind CSS + `shadcn/ui`（Radix UI）+ `cva` | 统一组件原语（Dialog / Popover / Select / Dropdown / Switch / Tabs / Tooltip）严格桥接 `tokens.css` 双舞台变量 |
| **动效体系** | `motion`（`LazyMotion`）+ CSS `@keyframes` + `damp()` | 共享 `layoutId` 滑翔、`AnimatePresence` 进出场、Radix `data-[state]` 与 60/120Hz 指针阻尼协同 |
| **状态与拖拽** | Zustand + `@dnd-kit/core` / `@dnd-kit/sortable` | Zustand 管理 UI/同步状态；任务列表数据以 Dexie `useLiveQuery` 响应式驱动 |
| **本地持久化** | Dexie.js（IndexedDB） | 强类型表结构、复合索引、事务保护，零首屏 WASM 开销 |
| **PWA** | `vite-plugin-pwa` (Workbox) | 自动生成 Manifest、Apple Touch Icon 与离线 App Shell Precache |
| **云端托管与代理** | Cloudflare Workers（Wrangler v4 Static Assets） | 单 Worker 同域服务静态页面 + `/api/auth/*` 无状态 OAuth Refresh 代理 |
| **测试体系** | Vitest + Playwright | 纯函数/合并引擎单测 + 桌面/iOS 双视口与离线 Mock 同步 E2E |

### 2.2 系统分层架构图

```
┌───────────────────────────────────────────────────────────────────────┐
│                          UI Layer (React 19)                          │
│   Desktop 3-Pane  │  iOS Mobile Shell (Bottom Tab + FAB + Swipe)      │
│   Quick-Add NLP   │  Detail Sheet / Search Modal / Settings & Backup  │
└─────────────────────────────────┬─────────────────────────────────────┘
                                  │ hooks / actions (Zustand + useLiveQuery)
┌─────────────────────────────────▼─────────────────────────────────────┐
│                      Domain & Application Layer                       │
│   TaskUseCases · RepeatEngine (RRULE) · NlpParser · FractionalIndex   │
│   FieldLwwMergeEngine · ConflictRecorder · ArchiveRollup              │
└──────────┬──────────────────────────────────────────┬─────────────────┘
           │ Read / Write (<5ms)                      │ Sync Cycle
┌──────────▼──────────────┐                ┌──────────▼─────────────────┐
│   Local Persistence     │                │      Sync Coordinator      │
│   Dexie.js (IndexedDB)  │◄───────────────│   AuthProvider (abstract)  │
│   - tasks / lists / ... │                │   DriveClient (REST v3)    │
│   - conflictRecords     │                │   DirtyQueue / Retry       │
│   - syncMeta            │                └──────────┬─────────────────┘
└─────────────────────────┘                           │
                            ┌─────────────────────────┴──────────────────┐
                            │ 同域 HTTPS (Cloudflare Worker)             │
                            │  - Static Assets (PWA Shell)               │
                            │  - /api/auth/* (AES-GCM HttpOnly Cookie)   │
                            └─────────────────────────┬──────────────────┘
                                                      │ Bearer access_token
                                           ┌──────────▼─────────────────┐
                                           │  Google Drive REST API v3  │
                                           │  Enaga/                    │
                                           │   ├─ state-active.json     │
                                           │   ├─ archive-YYYY.json     │
                                           │   └─ backups/*.json        │
                                           └────────────────────────────┘
```

### 2.3 Cloudflare Worker 无状态 OAuth Refresh Proxy 规范

为彻底解决 iOS PWA 每 1 小时需手动重新授权 Google 的痛点，同时保持**云端零数据库、任务数据 100% 仅存在用户 Google Drive**，Cloudflare Worker 仅承担以下职责：

#### 安全设计与凭据边界
- Worker Secrets（通过 `wrangler secret put` 注入，绝不入库）：
  - `GOOGLE_CLIENT_ID`
  - `GOOGLE_CLIENT_SECRET`
  - `COOKIE_ENCRYPTION_KEY`（32 字节 Base64，用于 AES-256-GCM 加密 Cookie）
- **Token 存放位置**：
  - `refresh_token`：由 Worker 使用 AES-256-GCM 加密后写入 `HttpOnly; Secure; SameSite=Lax; Path=/api/auth` Cookie（浏览器 JS 无法读取）。
  - `access_token`：Worker 刷新后通过 HTTPS JSON 响应体返回给前端，**前端仅保存在内存变量中**（不落 `localStorage` / `IndexedDB`），刷新页面或 token 临期前 5 分钟由前端自动调用 `POST /api/auth/refresh` 获取。

#### API 契约
| 端点 | 方法 | 职责与安全校验 |
| :--- | :--- | :--- |
| `/api/auth/login` | `GET` | 生成 PKCE `code_verifier` + 随机 `state`，加密存入短效 `HttpOnly` state cookie，302 重定向至 Google OAuth 2.0 授权页（`access_type=offline&prompt=consent`） |
| `/api/auth/callback` | `GET` | 校验 `state` 与 `code_verifier` 防止 CSRF/授权码劫持；向 `oauth2.googleapis.com/token` 换取 `refresh_token` 与 `access_token`；加密封装 `refresh_token` 至持久化 Cookie（`Max-Age=15552000` 180 天），302 回应用首页 |
| `/api/auth/refresh` | `POST` | 校验 `Origin` / `Referer` 同源性；解密 Cookie 中的 `refresh_token` 向 Google 换取新 `access_token`（若 Google 轮换返回新 `refresh_token`，同步覆写 Cookie）；返回 `{ accessToken, expiresIn, userEmail }` |
| `/api/auth/status` | `GET` | 校验加密 Cookie 是否存在且有效，返回 `{ authenticated: boolean, email?: string }`（不触发外网刷新） |
| `/api/auth/logout` | `POST` | 校验同源；尝试调用 Google `oauth2.googleapis.com/revoke` 吊销 Refresh Token，并清除本地 Auth Cookie |

#### Google Cloud Console 配置关键约束
- **OAuth 权限范围（最小权限）**：
  - `https://www.googleapis.com/auth/drive.file`（仅允许访问本应用创建或用户显式打开的文件，无法读取网盘内其他个人文件）
  - `openid`、`email`、`profile`（用于在设置页显示当前登录账号，避免多 Google 账号切换时混用）
- **发布状态提醒**：Google Cloud OAuth Consent Screen 若停留在 `Testing` 状态，Refresh Token 会在 **7 天后强制过期**。个人自用部署时务必在 Consent Screen 点击 **Publish App（In Production）**；个人仅给自己授权时无需提交 Google 公开审核（首次登录时点击“高级 -> 继续前往”确认即可永久保持 Refresh Token 长期有效）。

---

## 3. 维度三：数据模型与同步协议（Data & Sync Spec）

### 3.1 核心实体 TypeScript Schema

所有同步实体统一实现 `BaseEntity`，并预留 `schemaVersion` 与 V2 模块实体结构，确保 V2 上线时无缝兼容已有 Drive 数据文件。

```ts
export type DeviceId = string; // 首次初始化生成的 UUID，持久化在本地 syncMeta

export interface FieldStamp {
  /** 单调逻辑时间戳：max(Date.now(), lastSeenServerOrLocalTs + 1) */
  ts: number;
  /** 同毫秒并发时的确定性裁决字段（字典序较大者胜出） */
  deviceId: DeviceId;
}

export type FieldClock<K extends string> = Partial<Record<K, FieldStamp>>;

export interface BaseEntity {
  id: string;
  createdAt: number;
  updatedAt: number;
  /** 软删除时间戳（Tombstone）；非 null 表示在垃圾桶中，30 天后物理 GC */
  deletedAt: number | null;
  /** 从垃圾桶恢复的时间戳，用于正确裁决“一端恢复 vs 另一端旧删除” */
  restoredAt: number | null;
  fieldClock: FieldClock<string>;
}

export type Priority = 0 | 1 | 2 | 3; // 0: 无, 1: 低, 2: 中, 3: 高
export type TaskStatus = 'active' | 'completed';

export interface SubtaskItem {
  id: string;
  title: string;
  completed: boolean;
  sortOrder: string; // Fractional index
  updatedAt: number;
  deletedAt: number | null;
  fieldClock: FieldClock<'title' | 'completed' | 'sortOrder'>;
}

export interface RepeatRule {
  freq: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';
  interval: number; // >= 1
  /** 周重复时的星期数组：0(周日)-6(周六) */
  byWeekday?: number[];
  /** 月重复时的日期：1-31，或 -1 表示月末最后一天 */
  byMonthDay?: number;
  /** 'SCHEDULE': 按原定计划日期推算下次；'COMPLETION': 按实际完成日期顺延 */
  anchor: 'SCHEDULE' | 'COMPLETION';
  endDate?: string | null; // YYYY-MM-DD
  maxCount?: number | null;
  completedCount?: number;
}

export type TaskSyncField =
  | 'listId'
  | 'title'
  | 'content'
  | 'status'
  | 'completedAt'
  | 'priority'
  | 'startDate'
  | 'dueDate'
  | 'dueTime'
  | 'isAllDay'
  | 'timeZone'
  | 'repeatRule'
  | 'tags'
  | 'sortOrder'
  | 'isPinned';

export interface TaskEntity extends BaseEntity {
  listId: string; // 'inbox' 或自定义清单 ID
  title: string;
  content: string;
  status: TaskStatus;
  completedAt: number | null;
  priority: Priority;
  startDate: string | null; // YYYY-MM-DD
  dueDate: string | null;   // YYYY-MM-DD
  dueTime: string | null;   // HH:mm
  isAllDay: boolean;
  timeZone: string;         // e.g. 'Asia/Shanghai'
  repeatRule: RepeatRule | null;
  tags: string[];           // TagEntity.id[]
  subtasks: SubtaskItem[];
  sortOrder: string;        // Fractional index string (e.g. 'a0', 'a0V')
  isPinned: boolean;
  fieldClock: FieldClock<TaskSyncField>;
}

export interface ListEntity extends BaseEntity {
  name: string;
  folderId: string | null;
  color: string;
  icon: string;
  sortOrder: string;
  sortBy: 'manual' | 'dueDate' | 'priority' | 'title';
  archived: boolean;
  fieldClock: FieldClock<'name' | 'folderId' | 'color' | 'icon' | 'sortOrder' | 'sortBy' | 'archived'>;
}

export interface FolderEntity extends BaseEntity {
  name: string;
  sortOrder: string;
  collapsed: boolean;
  fieldClock: FieldClock<'name' | 'sortOrder' | 'collapsed'>;
}

export interface TagEntity extends BaseEntity {
  name: string;
  color: string;
  sortOrder: string;
  fieldClock: FieldClock<'name' | 'color' | 'sortOrder'>;
}

export interface UserSettingsEntity extends BaseEntity {
  id: 'singleton';
  theme: 'system' | 'light' | 'dark';
  weekStart: 0 | 1; // 0: 周日, 1: 周一
  defaultListId: string;
  showOverdueInToday: boolean;
  enableSwipeGestures: boolean;
  pomodoroWorkMinutes: number;  // V2 预留
  pomodoroBreakMinutes: number; // V2 预留
  fieldClock: FieldClock<
    | 'theme'
    | 'weekStart'
    | 'defaultListId'
    | 'showOverdueInToday'
    | 'enableSwipeGestures'
    | 'pomodoroWorkMinutes'
    | 'pomodoroBreakMinutes'
  >;
}

// ---------- V2 预留同步实体（一期随 Snapshot 透传保留） ----------

export interface PomodoroSessionEntity extends BaseEntity {
  taskId: string | null;
  startedAt: number;
  endedAt: number;
  durationSec: number;
  mode: 'countdown' | 'stopwatch';
  completed: boolean;
  note: string;
}

export interface HabitEntity extends BaseEntity {
  name: string;
  icon: string;
  color: string;
  frequency: 'daily' | 'weekly_days' | 'weekly_count';
  targetDays: number[];
  targetCountPerWeek: number;
  sortOrder: string;
  archived: boolean;
}

export interface HabitLogEntity extends BaseEntity {
  habitId: string;
  date: string; // YYYY-MM-DD
  status: 'done' | 'skipped';
  note: string;
}

// ---------- 本地专属元数据（不上传 Drive） ----------

export interface ConflictRecordEntity {
  id: string;
  taskId: string;
  taskTitle: string;
  field: 'content';
  discardedValue: string;
  keptValue: string;
  discardedAt: number;
  sourceDeviceId: DeviceId;
  detectedAt: number;
  resolved: boolean;
}

export interface SyncMetaEntity {
  key: 'primary';
  deviceId: DeviceId;
  driveFolderId: string | null;
  activeFileId: string | null;
  lastHeadRevisionId: string | null;
  lastSyncedModifiedTime: string | null;
  lastSyncAt: number | null;
  lastLogicalClock: number;
  hasPendingLocalChanges: boolean;
  lastBackupDate: string | null; // YYYY-MM-DD
}
```

### 3.2 IndexedDB（Dexie.js）表与索引设计

```ts
// 数据库名: 'enaga_db', version 1
{
  tasks: 'id, listId, status, dueDate, completedAt, deletedAt, updatedAt, sortOrder, *tags',
  lists: 'id, folderId, archived, deletedAt, sortOrder',
  folders: 'id, deletedAt, sortOrder',
  tags: 'id, name, deletedAt, sortOrder',
  settings: 'id',
  pomodoroSessions: 'id, taskId, startedAt, deletedAt',
  habits: 'id, archived, deletedAt, sortOrder',
  habitLogs: 'id, habitId, date, [habitId+date], deletedAt',
  conflictRecords: 'id, taskId, resolved, detectedAt',
  syncMeta: 'key'
}
```

### 3.3 Google Drive 文件结构与生命周期

应用授权 `drive.file` 后，在用户 Google Drive 根目录创建专属文件夹 `Enaga/`：

```text
Enaga/
├── state-active.json               # 活跃主文件（核心双向同步文件）
├── archive-2026.json               # 年度历史归档（completedAt 超过 90 天的任务）
├── archive-2025.json
└── backups/
    ├── backup-2026-12-10.json      # 每日首次成功同步后自动生成的只读备份
    └── ...                         # 自动清理，仅滚动保留最近 7 份
```

#### `DriveActiveSnapshot` 文件结构
```ts
export interface DriveActiveSnapshot {
  schemaVersion: 1;
  exportedAt: number;
  lastModifiedByDevice: DeviceId;
  tasks: TaskEntity[]; // 含 active、近 90 天内 completed、近 30 天内 tombstone
  lists: ListEntity[];
  folders: FolderEntity[];
  tags: TagEntity[];
  settings: UserSettingsEntity;
  pomodoroSessions: PomodoroSessionEntity[]; // V2 预留透传
  habits: HabitEntity[];                     // V2 预留透传
  habitLogs: HabitLogEntity[];               // V2 预留透传
}
```

- **自动归档规则（Archive Rollup）**：每次合并后，若存在 `status === 'completed' && deletedAt === null && completedAt < now - 90天` 的任务，仅当**本地已确认完成归档写入对应年份 `archive-YYYY.json` 后**，才将其从 `state-active.json` 移出，确保历史任务永不丢失。
- **每日滚动备份（Daily Backup Rotation）**：每个自然日（按本地日期 `YYYY-MM-DD`）首次同步发现云端已有内容且变更时，在上传前或上传后生成一份 `backups/backup-YYYY-MM-DD.json`，自动删除超出 7 天的旧备份文件。

### 3.4 确定性同步与字段级 LWW 合并协议

#### 同步触发时机
1. 应用启动冷加载（后台静默拉取，不阻塞本地 Dexie 渲染）。
2. 页面恢复可见（`document.visibilitychange === 'visible'`，且距上次同步 > 15s）。
3. 网络恢复在线（`window.addEventListener('online')`）。
4. 本地产生变更后防抖 **2.5 秒** 自动同步（期间若断网，标记 `hasPendingLocalChanges = true` 待联网自动补传）。
5. 前台驻留每 **60 秒** 轻量检测远端 `modifiedTime` / `headRevisionId` 是否有变化。
6. 用户点击顶部/设置页「立即同步」。

#### 单调逻辑时钟（抵抗端侧系统时间偏斜）
- 每次本地写入字段时生成 `FieldStamp`：
  ```ts
  nextTs = Math.max(Date.now(), syncMeta.lastLogicalClock + 1);
  ```
- 每次从远端 Pull 到快照后，更新本地 `lastLogicalClock = Math.max(lastLogicalClock, remoteMaxStampTs)`。
- 平局裁决函数 `isRemoteStampNewer(localStamp, remoteStamp)`：
  - 若 `remoteStamp.ts !== localStamp.ts`，`remoteStamp.ts > localStamp.ts` 胜出。
  - 若 `remoteStamp.ts === localStamp.ts`，比较 `remoteStamp.deviceId > localStamp.deviceId`（确定性、满足交换律与结合律）。

#### 合并规则（Merge Engine）
1. **实体对齐**：按 `entity.id` 做全外连接（Local ∪ Remote）。单侧存在且未过期 GC 的实体直接保留；若某端已在远端超过 30 天 GC 窗口且本地从未修改过则同步移除。
2. **软删除与恢复裁决（Tombstone vs Restore）**：
   - 计算 `effectiveDeleteTs = entity.deletedAt ?? 0` 与 `effectiveRestoreTs = entity.restoredAt ?? 0`。
   - 取两侧最大的状态变更时间戳：若 `max(deletedAt) > max(restoredAt)`，合并结果保持 `deletedAt = max(deletedAt)`；否则 `deletedAt = null` 且 `restoredAt = max(restoredAt)`。
3. **任务核心字段级 LWW**：
   - 对 `TaskSyncField` 的每个字段独立比较 `local.fieldClock[f]` 与 `remote.fieldClock[f]`，取胜出方的字段值与对应 `FieldStamp`。
4. **备注（`content`）并发编辑防丢兜底**：
   - 若同一条任务两端 `fieldClock.content` 均有记录、值不相同（`local.content !== remote.content`），且两端在该字段上的修改时间均晚于上次共同同步基线（或互相独立离线产生非空覆盖）：
   - 按 `FieldStamp` 胜出方写入主字段，同时自动在本地 `conflictRecords` 插入一条记录（含被覆盖文本 `discardedValue`、胜出文本与时间戳），UI 在设置页与任务详情顶部提示「发现备注历史冲突，点击查看/恢复」。
5. **子任务（`subtasks`）合并**：
   - 按 `subtask.id` 对齐，每个子任务内对 `title` / `completed` / `sortOrder` 各自执行字段级 LWW，同时遵循子任务级 `deletedAt` 软删除。
6. **幂等与交换律保证**：
   - 必须保证 `merge(A, B) === merge(B, A)`（除本地 `conflictRecords` 视图提示外，同步实体结果严格一致）且 `merge(merge(A, B), B) === merge(A, B)`。

#### 乐观锁 Pull → Merge → Push 流程
1. 查询 `state-active.json` 元数据（`id, headRevisionId, modifiedTime`）。
2. 若远端 `headRevisionId === syncMeta.lastHeadRevisionId` 且本地无脏变更（`!hasPendingLocalChanges`）→ 直接结束（零流量下载）。
3. 若远端有变化：下载远端 JSON → 在内存中执行 `mergeSnapshots(local, remote)` → 写回本地 Dexie 事务（**只有本地发生真实字段变化才刷新 UI**）。
4. 若本地有新增/被合并后的新内容需回传云端：
   - 调用 Drive `PATCH /upload/drive/v3/files/{fileId}?uploadType=multipart` 上传合并后的完整快照。
   - **并发冲突保护**：上传前先对比远端当前 `headRevisionId` 与本轮拉取时记录的 `pulledRevisionId`；若在上传前已被另一设备抢先更新（或 Drive 返回 `412 Precondition Failed`），立即回退并重新执行 Pull → Merge → Push（指数退避，最多重试 3 次）。
   - **Token 失效保护**：若 Drive 返回 `401 Unauthorized`，同步器自动调用 `AuthProvider.refreshAccessToken(force: true)` 后无感重试 1 次；仍失败则将状态置为 `auth_required` 而不丢弃任何本地数据。

---

## 4. 维度四：测试策略、质量门禁与验收闭环（Testing & Quality Loop）

### 4.1 自动化质量门禁（`pnpm verify`）

本项目采用高速 Rust/Go 工具链与完整测试门禁。每个里程碑收口及合并前必须执行 `pnpm verify`，顺序如下且**全部零错误通过**：

```bash
pnpm verify
# 等价于串行执行：
# 1. pnpm format:check   -> oxfmt --check .
# 2. pnpm lint           -> oxlint --deny-warnings
# 3. pnpm check:size     -> node scripts/check-size.mjs（对 oxlint 未覆盖的文件/边界做体量兜底校验）
# 4. pnpm typecheck      -> tsgo --noEmit
# 5. pnpm test:unit      -> vitest run
# 6. pnpm test:e2e       -> playwright test
# 7. pnpm build          -> vite build
# 8. pnpm worker:check   -> wrangler deploy --dry-run
```

> **工具链与硬门禁配置要点**：
> - `tsconfig.json` 严格开启 `strict: true`、`noUncheckedIndexedAccess: true`、`exactOptionalPropertyTypes: true`（视三方库兼容性微调），由 Go 原生编译器 `@typescript/native-preview`（`tsgo`）执行全量校验。
> - `oxlint` 开启 TypeScript / React / Hooks / Correctness 规则集，禁止未处理 Promise 与隐式 `any`。
> - **代码体量硬门禁（强制，零例外）**：所有业务源码（`src/**` 与 `worker/**`）必须严格满足**单文件不超过 500 行**与**单函数不超过 100 行**，在 `oxlint.json` 中通过 `overrides` 对 `src/**` 与 `worker/**` 显式配置以下规则并置为 `"error"`：
>   - `"max-lines": ["error", { "max": 500, "skipBlankLines": false, "skipComments": false }]`
>   - `"max-lines-per-function": ["error", { "max": 100, "skipBlankLines": false, "skipComments": false }]`
>   - 若当前 `oxlint` 版本对特定文件类型（如 `.css`）或语法边界存在未覆盖情况，由 `pnpm verify` 中的轻量脚本（`pnpm check:size`）执行同口径行/函数兜底检查，确保门禁无死角。
> - **React 组件与 Hooks 模块化拆分规范**：
>   - 单个 React 组件文件超过或接近 300 行时，按职责拆分为容器组件、展示子组件（如列表行、工具栏、弹窗内容）与纯计算模块，严禁在单文件堆砌多套视图。
>   - 状态管理、副作用、快捷键绑定、手势阻尼计算与同步协调逻辑必须抽离为独立自定义 Hook（`use*.ts`）或纯函数（`src/core/*` / 同级 `*.utils.ts`），确保单个组件渲染函数与单个 Hook 函数均严格控制在 100 行以内。
>   - 样式文件（如 `tokens.css`、组件样式）同样遵守单文件 ≤ 500 行上限，超出时按主题 Token / 基础组件 / 布局域拆分。
> - `oxfmt` 统一全仓 `.ts` / `.tsx` / `.json` / `.css` 风格。

### 4.2 单元测试矩阵（Vitest）

| 测试模块 | 必测覆盖边界 |
| :--- | :--- |
| **Merge Engine** | 1) 两端修改同一任务不同字段（A 改完成、B 改备注）无损合并<br>2) 交换律 `merge(A, B) === merge(B, A)` 与幂等律验证<br>3) Tombstone 软删除 vs 离线恢复（`restoredAt > deletedAt` 胜出；30 天 GC 边界）<br>4) 端侧系统时间倒拨 1 小时后的单调逻辑时钟保护<br>5) 备注并发覆盖生成 `ConflictRecordEntity`<br>6) 子任务同增、同删、独立勾选合并 |
| **Repeat Engine (RRULE)** | 1) 每日/每周多选日（跨周日/周一边界）/每月/每年推算<br>2) 月末边界：`1月31日` 每月重复 → `2月28日/29日` → `3月31日`（不漂移）<br>3) `SCHEDULE` vs `COMPLETION` 锚点差异<br>4) `endDate` 与 `maxCount` 终止条件 |
| **NLP Quick-Add Parser** | 1) 中英文混合日期时间识别（今天/明天/下周五 15:00/3pm）<br>2) `#标签`、`!高`/`!3`、`~清单名` 与重复规则组合提取<br>3) 被识别片段与残余纯标题清洗准确性<br>4) 用户点击移除某个 Chip 后保留原始字面文本的逻辑 |
| **Fractional Index** | 连续头插、尾插、中插 500 次不产生碰撞或长度爆炸；相等 Key 时的安全重平衡 |
| **Worker OAuth Proxy** | PKCE `state` 校验失败拦截、AES-256-GCM 加解密完整性与篡改检测、Origin 跨站拦截、Refresh Token 轮换更新 Cookie |

### 4.3 E2E 自动化测试矩阵（Playwright）

E2E 环境在本地启动 Vite/Preview + 可编程控制的 **Mock Google Drive Server**（模拟 Drive API v3 的文件 CRUD、`headRevisionId` 递增、可控延迟、401 Token 过期与 412 并发冲突）：

1. **双端离线并发编辑 & 重连收敛闭环（核心必测）**
   - 创建两个独立 BrowserContext：`Desktop (1440×900)` 与 `iPhone (393×852, hasTouch: true)`，连接同一个 Mock Google Drive 账号并完成初始同步。
   - 双方同时调用 `context.setOffline(true)` 进入离线模式。
   - Desktop 离线将任务 X 标为完成并添加子任务；iPhone 离线修改任务 X 的备注与优先级，并新建一条带 `#工作` 与 `明天` 重复规则的任务 Y。
   - 双方恢复联网 `setOffline(false)` 触发同步；断言双端最终任务数、任务 X 的状态/备注/优先级/子任务、任务 Y 属性完全收敛一致，零数据丢失。
2. **乐观锁冲突与 401 自动续期回归**
   - Mock Drive 注入一次 `401`（验证自动调用 `/api/auth/refresh` 静默续期并成功重试）与一次上传前 `headRevisionId` 抢先变更（验证自动重拉合并并成功上传）。
3. **桌面三栏交互与键盘流**
   - 创建清单/文件夹、`Q` 快速输入带自然语言芯片任务、`⌘K` 搜索跳转、空格完成重复任务自动生成下一周期。
4. **iOS 视口单手交互与防边缘冲突**
   - 验证底部 Tab 切换、FAB 弹出 Quick Add、列表中间区域左滑露出改期/删除操作、屏幕最左 `10px` 边缘滑动**不触发**列表横滑。
5. **PWA 离线启动**
   - 首次加载完成 Service Worker 注册后断网刷新页面，验证仍可正常读取 IndexedDB 中的清单与任务并新增待办。

### 4.4 macOS & iOS 真机验收清单（Release Checklist）

每个里程碑完成部署到 Cloudflare Workers 域名后，人工执行以下真机检查：

- [ ] **macOS 安装**：Chrome / Safari 可将站点安装为独立桌面 App，图标与窗口标题正常，无浏览器多余地址栏。
- [ ] **iOS 安装**：iPhone Safari「添加到主屏幕」后从主屏启动为全屏独立模式，状态栏与底部 Home Indicator 安全区无遮挡或白边。
- [ ] **iOS 软键盘与手势**：点击右下 FAB 弹起键盘时，自然语言解析芯片条与保存按钮不被键盘遮挡；右滑返回上一级页面时不会误触任务左滑操作。
- [ ] **真实 Google OAuth 与 >1 小时静默续期**：登录个人 Google 账号，检查 Google Drive 已生成 `Enaga/state-active.json`；静置 > 65 分钟后再次在 iPhone/Mac 操作，确认无需重新弹窗登录即可自动完成同步。
- [ ] **双端飞行模式实战**：Mac 与 iPhone 同时开启飞行模式各自编辑任务，恢复网络后双端状态 10 秒内收敛一致，Drive `backups/` 出现当日备份。

---

## 5. 推荐项目目录结构（Directory Layout）

```text
enaga/
├── docs/
│   └── SPEC.md                      # 本文档（项目唯一权威架构规范）
├── public/
│   └── icons/                       # PWA 192/512/apple-touch-icon 图标
├── src/
│   ├── core/                        # 纯 TypeScript 领域逻辑（零 DOM / 零 React 依赖）
│   │   ├── types.ts                 # 全部实体、Clock、Snapshot 类型定义
│   │   ├── clock.ts                 # 单调逻辑时钟与 FieldStamp 比较
│   │   ├── fractionalIndex.ts       # 拖拽排序键生成器
│   │   ├── merge.ts                 # 字段级 LWW 合并引擎与 Tombstone GC
│   │   ├── repeat.ts                # RRULE 重复周期计算引擎
│   │   ├── nlp.ts                   # 中英文自然语言解析器（含 Chip 偏移定位）
│   │   └── archive.ts               # 90 天已完成归档拆分逻辑
│   ├── db/
│   │   ├── dexie.ts                 # IndexedDB Schema 定义与实例
│   │   └── repositories.ts          # 事务化 CRUD（自动维护 fieldClock 与 dirty 标记）
│   ├── sync/
│   │   ├── authProvider.ts          # AuthProvider 接口 + WorkerAuthProvider / MockAuthProvider
│   │   ├── driveClient.ts           # Google Drive REST API v3 封装
│   │   ├── syncEngine.ts            # Pull -> Merge -> Optimistic Push 状态机与退避重试
│   │   └── backupService.ts         # 每日滚动备份与本地 JSON 导入导出
│   ├── state/
│   │   └── appStore.ts              # Zustand：当前选中视图/任务、主题、同步状态、快捷键状态
│   ├── features/
│   │   ├── tasks/                   # 任务列表、快速添加（NLP Chips）、子任务、详情面板
│   │   ├── sidebar/                 # 智能清单、文件夹、自定义清单、标签管理
│   │   ├── search/                  # ⌘K 全局搜索弹窗与移动端搜索 Tab
│   │   ├── settings/                # 同步向导、备份管理、冲突恢复箱、主题设置
│   │   └── v2/                      # V2 预留目录（eisenhower / calendar / pomodoro / habits）
│   ├── ui/
│   │   ├── layout/                  # DesktopThreePane / MobileShell / BottomTabs / SafeArea
│   │   ├── gestures/                # SwipeableTaskRow（防边缘冲突左滑组件）
│   │   └── primitives/              # 基于 Radix + Tailwind 封装的基础组件
│   ├── App.tsx
│   ├── main.tsx
│   └── index.css
├── worker/
│   ├── index.ts                     # Cloudflare Worker 入口（路由 /api/auth/* + ASSETS）
│   ├── auth.ts                      # Google OAuth PKCE / Token Exchange / Refresh
│   ├── crypto.ts                    # Web Crypto API AES-256-GCM Cookie 加解密
│   └── types.ts                     # Env Secrets 类型声明
├── tests/
│   ├── unit/                        # Vitest 单元测试（merge / repeat / nlp / crypto / index）
│   └── e2e/
│       ├── mockDriveServer.ts       # 可控延迟/冲突/401 的本地 Mock Google Drive HTTP 服务
│       ├── offline-sync.spec.ts     # Desktop + iOS 双端离线编辑重连合并测试
│       ├── desktop-flow.spec.ts     # 桌面三栏与快捷键测试
│       └── ios-gestures.spec.ts     # iOS 视口底部栏/FAB/防边缘左滑测试
├── .oxfmtrc.json                    # oxfmt 格式化配置
├── oxlint.json                      # oxlint 静态检查配置
├── tsconfig.json                    # 严格 TS 配置（由 tsgo 检查）
├── vite.config.ts                   # Vite + vite-plugin-pwa 配置
├── vitest.config.ts
├── playwright.config.ts
├── wrangler.jsonc                   # Cloudflare Workers + Static Assets 配置
└── package.json                     # 含 verify / format / lint / typecheck / test:* 脚本
```

---

## 6. 里程碑规划（Milestones M1–M6）

| 里程碑 | 目标范围 | 关键交付物与验收标准 |
| :--- | :--- | :--- |
| **M1 · 工程基座与质量门禁** | 脚手架、PWA 清单、Worker 空壳与工具链 | 搭建 Vite+React+TS+Tailwind+Radix+PWA；配齐 `oxfmt`、`oxlint`（含 `src/**` 与 `worker/**` 的 `max-lines` ≤ 500 与 `max-lines-per-function` ≤ 100 硬门禁）、`check:size` 兜底脚本、`tsgo`、`vitest`、`playwright`、`wrangler.jsonc`；跑通空白项目 `pnpm verify` 全绿 |
| **M2 · 领域引擎与本地离线库** | `src/core/*` + `src/db/*` + 全套核心单测 | 完成全量 Schema（含 V2 预留）、Dexie 事务仓库、字段级 LWW 合并器、Tombstone GC、Fractional Index、RRULE、中英文 NLP 解析器及 Vitest 边界单测 100% 通过 |
| **M3 · OAuth 代理与 Drive 同步** | `worker/*` + `src/sync/*` | 实现 Cloudflare Worker PKCE + AES-GCM Cookie 静默续期；实现 `Enaga/` 文件布局、`state-active.json` 乐观锁双向同步、90 天归档、7 天滚动备份与本地冲突恢复箱 |
| **M4 · 桌面三栏与 iOS 响应式 UI** | `src/ui/*` + `src/features/*`（MVP 全部界面） | 完成雾霾蓝浅/深色主题、桌面三栏+快捷键、iOS 底部 Tab/FAB/防边缘冲突左滑、智能清单、自定义清单/文件夹、子任务、NLP Chips 与全局搜索 |
| **M5 · MVP 质量闭环与真机发布** | 完整 E2E + `pnpm verify` + 真机验证 | 完成 Playwright Desktop+iOS 双视口及双端离线 Mock Drive 同步 E2E；`pnpm verify` 全绿（含 `src/**` 与 `worker/**` 单文件 ≤ 500 行、单函数 ≤ 100 行体量门禁零违规）；完成 macOS + iPhone 真机清单验收 |
| **M6 · V2 扩展视图（二期）** | `src/features/v2/*` | 增量交付四象限、日历（月/周/日）、番茄专注计时与统计、习惯打卡与热力图，并完成 V2 回归门禁 |
