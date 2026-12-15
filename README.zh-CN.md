<p align="center">
  <img src="public/icons/favicon.svg" width="96" height="96" alt="Enaga 图标" />
</p>

<h1 align="center">Enaga</h1>

<p align="center">
  <strong>本地优先的个人任务管理与时间效率 PWA</strong><br />
  IndexedDB 毫秒级响应 · Google Drive 直接同步 · 零第三方数据库 · 内置远程 MCP 服务（OAuth 2.1）
</p>

<p align="center">
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT" /></a>
  <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflareworkers&logoColor=white" alt="Cloudflare Workers" />
  <img src="https://img.shields.io/badge/MCP-OAuth%202.1-6E56CF" alt="MCP OAuth 2.1" />
  <img src="https://img.shields.io/badge/PWA-Offline--First-5A0FC8" alt="PWA Offline-First" />
</p>

<p align="center">
  <a href="./README.md">English</a> · <strong>简体中文</strong>
  <br />
  <a href="#为什么选择-enaga">核心亮点</a> ·
  <a href="#功能特性">功能特性</a> ·
  <a href="#系统架构">系统架构</a> ·
  <a href="#快速开始">快速开始</a> ·
  <a href="#自托管部署cloudflare-workers">自托管部署</a> ·
  <a href="#远程-mcp-服务oauth-21">MCP 服务</a>
</p>

---

## 为什么选择 Enaga

**Enaga**（得名于银喉长尾山雀，_Aegithalos caudatus_）是一款开源、离线优先的个人任务与时间管理 Web 应用，兼顾桌面端（macOS / Windows / Linux PWA）与移动端（iOS Safari 独立安装 PWA）体验。

- **数据完全归你所有**：所有任务、清单、习惯与专注记录默认保存在本地 **IndexedDB**（`Dexie.js`），实现 `<5ms` 极速响应；可选直连你自己的 **Google Drive**（仅申请最小 `drive.file` 权限，存放在 `Enaga/` 目录），不依赖任何第三方业务数据库。
- **真正离线可用的 PWA**：基于 Workbox 的完整离线预缓存、桌面端 Launch Queue 启动路由与移动端原生手势（左滑操作、底部抽屉、下拉同步）。
- **中英双语 NLP 与中国农历**：支持内联自然语言解析时间、优先级、标签、清单与重复规则，完整支持农历日期选择、日历视图农历标注及农历重复（含闰月处理）。
- **内置远程 MCP 服务**：提供基于 OAuth 2.1（PKCE `S256`、动态客户端注册、CIMD 与刷新令牌轮换）的 Streamable HTTP `/mcp` 接口，让 AI 助手安全读写你的日程。
- **多通道定时提醒**：可选基于 Cloudflare Durable Object 的定时调度器，支持 Web Push（VAPID）、Bark 与自定义 Webhook，内置免打扰时段与通知延后（Snooze）。

---

## 功能特性

### 任务管理与智能视图

- **智能视图**：`收集箱`、`今天`（含独立逾期分区）、`最近 7 天`、`全部`、`已完成`、`回收站`。
- **精细组织**：自定义文件夹与清单、彩色标签、四级优先级（`无` / `低` / `中` / `高`）、子任务拆解、置顶任务及跨分组拖拽排序。
- **灵活重复规则**：支持按计划时间或完成时间推进的每天/每周/每月/每年重复，同时覆盖**公历**与**中国农历**（含闰月策略）。
- **云端同步与滚动快照**：字段级 LWW 冲突合并，在 Google Drive 维护 `state-active.json`、按年归档的 `archive-YYYY.json` 及 7 天滚动 `backups/`，同时支持本地 JSON 导出与导入。

### 双语 NLP 快速录入与批量日程解析

输入框直接键入自然语言即可实时提取日期、时间、优先级（`!high` / `!1..3`）、标签（`#tag`）、清单（`~list`）与重复周期，并支持剪贴板批量日程导入：

```text
明天下午3点交周报 !high #工作 ~Work
每年农历五月初五 端午节筹备
tomorrow 9am Standup !2 #team every weekday
```

### 扩展效率视图

| 视图                         | 能力说明                                                               |
| ---------------------------- | ---------------------------------------------------------------------- |
| **日历视图**                 | 月视图、周视图、日时间轴，支持拖拽排期、时长调整、未排期抽屉及农历显示 |
| **四象限（艾森豪威尔矩阵）** | 按重要与紧急程度四象限聚焦待办，支持一键完成与快速整理                 |
| **番茄钟专注**               | 环形计时器、专注统计、关联任务以及内置 Web Audio 白噪音                |
| **习惯打卡**                 | 每日打卡/跳过记录、连续天数统计、自定义图标与热力图                    |

### 多通道提醒与隐私安全设计

- **无服务器定时调度**：`UserPushScheduler` Durable Object 按用户隔离保存提醒计划，准点通过 **Web Push（RFC 8291 / VAPID）**、**Bark** 或 **HTTPS Webhook** 投递，并支持免打扰与通知延后。
- **默认安全加固**：Refresh Token 经 AES-256-GCM 加密后存入 `HttpOnly` `__Secure-` Cookie；全站强制 `Content-Security-Policy`；出站请求内置严格 HTTPS 与 SSRF 主机校验；OAuth 动态注册内置限流与容量上限；零埋点遥测。

---

## 系统架构

```mermaid
flowchart LR
  Browser["浏览器 PWA (React 19 + Dexie IndexedDB + SW)"]
  Worker["Cloudflare Worker (/api/auth, /api/push, /mcp, /oauth)"]
  PushDO["Durable Object: UserPushScheduler"]
  OAuthDO["Durable Object: McpOAuthStore"]
  Drive["Google Drive (Enaga/ 快照与滚动备份)"]
  Channels["Web Push / Bark / HTTPS Webhook"]
  Agent["AI Agent (通过 OAuth 2.1 连接 MCP)"]

  Browser <-->|"OAuth PKCE 与提醒同步"| Worker
  Browser <-->|"直连 drive.file 同步"| Drive
  Worker <--> PushDO
  Worker <--> OAuthDO
  PushDO -->|"定时闹钟与多通道投递"| Channels
  Agent <-->|"Streamable HTTP /mcp + Bearer Token"| Worker
  Worker <-->|"为 MCP 代理读写 drive.file"| Drive
```

---

## 键盘快捷键

<details>
<summary>展开查看桌面端快捷键列表</summary>

| 快捷键                 | 功能                                    |
| ---------------------- | --------------------------------------- |
| `Cmd/Ctrl + K`         | 打开全局搜索                            |
| `Cmd/Ctrl + ,`         | 打开设置弹窗                            |
| `N` 或 `Q`             | 聚焦快速添加输入框                      |
| `J` / `↓`              | 向下移动选中任务                        |
| `K` / `↑`              | 向上移动选中任务                        |
| `Space` 或 `X`         | 切换完成状态                            |
| `0` / `1` / `2` / `3`  | 设置优先级（`无` / `低` / `中` / `高`） |
| `T` / `M`              | 将选中任务改期到今天 / 明天             |
| `Backspace` / `Delete` | 删除选中任务                            |
| `?`                    | 打开使用指南与快捷键说明                |
| `Esc`                  | 关闭弹窗 / 取消当前操作                 |

</details>

---

## 快速开始

### 环境要求

- **Node.js** 22.19+
- **pnpm**（`packageManager`: `pnpm@12.23.0`）

### 本地运行

```bash
pnpm install --frozen-lockfile
pnpm dev
```

### 校验与测试命令

```bash
pnpm format:check   # 检查代码格式 (oxfmt)
pnpm lint           # 静态检查，零警告要求 (oxlint)
pnpm check:size     # 检查样式表文件行数上限（JS/TS 由 oxlint 检查）
pnpm typecheck      # TypeScript 7 (tsc) 类型检查
pnpm test:unit      # 运行 Vitest 单元测试
pnpm test:e2e       # 运行 Playwright 端到端测试
pnpm build          # 构建前端产物与 Service Worker
pnpm worker:check   # 预检 Cloudflare Worker 打包
pnpm verify         # 执行完整验证流水线
```

---

## 自托管部署（Cloudflare Workers）

Enaga 开箱即可作为纯本地 PWA 运行；如需开启跨设备 Google Drive 同步、远程 MCP 访问及云端定时提醒，可部署仓库自带的 Cloudflare Worker。

### 1. 配置 Google Cloud OAuth

1. 在 Google Cloud Console 中启用 **Google Drive API**。
2. 配置 OAuth 同意屏幕，添加以下 Scope：
   - `https://www.googleapis.com/auth/drive.file`
   - `openid`
   - `email`
   - `profile`
3. 创建 **Web 应用** 类型的 OAuth 2.0 客户端 ID，并将 `https://<your-worker-domain>/api/auth/callback` 加入 **已获授权的重定向 URI**。

### 2. 配置 Worker Secrets

生成 32 字节加密密钥并通过 Wrangler 注入（切勿将密钥写入代码仓库）：

```bash
openssl rand -base64 32
pnpm exec wrangler secret put GOOGLE_CLIENT_ID
pnpm exec wrangler secret put GOOGLE_CLIENT_SECRET
pnpm exec wrangler secret put COOKIE_ENCRYPTION_KEY
```

<details>
<summary>查看全部 Worker 环境变量说明</summary>

| 变量名                      | 是否必填          | 用途说明                                                       |
| --------------------------- | ----------------- | -------------------------------------------------------------- |
| `GOOGLE_CLIENT_ID`          | 同步/MCP 必填     | Google OAuth 2.0 客户端 ID                                     |
| `GOOGLE_CLIENT_SECRET`      | 同步/MCP 必填     | Google OAuth 2.0 客户端密钥                                    |
| `COOKIE_ENCRYPTION_KEY`     | 同步/MCP/推送必填 | Base64 编码的 32 字节 AES-256-GCM 密钥                         |
| `GOOGLE_OAUTH_REDIRECT_URI` | 可选              | 显式覆盖 OAuth 回调地址（默认为 `<origin>/api/auth/callback`） |
| `VAPID_PUBLIC_KEY`          | Web Push 可选     | P-256 VAPID 公钥（base64url）                                  |
| `VAPID_PRIVATE_KEY`         | Web Push 可选     | P-256 VAPID 私钥（base64url）                                  |
| `VAPID_SUBJECT`             | Web Push 可选     | VAPID 联系地址（`mailto:...` 或 `https://...`）                |

</details>

### 3. 构建并部署

```bash
pnpm build && pnpm exec wrangler deploy
```

> **提示**：如需把个人 `account_id` 与自定义域名保存在本地而不入库，可复制 `wrangler.jsonc` 为已被 `.gitignore` 忽略的 `wrangler.local.jsonc`，再运行 `pnpm deploy:local`。

---

## 远程 MCP 服务（OAuth 2.1）

Enaga 在 `https://<your-worker-domain>/mcp` 提供远程 Streamable HTTP [Model Context Protocol](https://modelcontextprotocol.io/) 端点，复用同一套 Google OAuth 凭据，完整实现 OAuth 2.1（`S256` PKCE、RFC 9728 / RFC 8414 元数据发现、RFC 7591 动态客户端注册、CIMD、刷新令牌轮换与 RFC 7009 令牌撤销）。

- **服务地址**：`https://<your-worker-domain>/mcp`
- **权限范围**：`tasks:read`、`tasks:write`
- **配套 Agent Skill**：可安装 [`skills/enaga/SKILL.md`](./skills/enaga/SKILL.md)，让 AI 助手直接掌握双语 NLP、中国农历重复与每日复盘工作流。

<details>
<summary>查看全部 13 个 MCP 工具与 5 个 MCP 资源</summary>

#### 工具列表（Tools）

| 工具名            | 所需 Scope    | 功能说明                                                                    |
| ----------------- | ------------- | --------------------------------------------------------------------------- |
| `get_agenda`      | `tasks:read`  | 获取今日日程概览（逾期任务、今日到期、收集箱计数、活跃习惯）                |
| `list_tasks`      | `tasks:read`  | 按 `view`、`listId`、`tag`、`priority`、`query`、`date` 或 `limit` 筛选任务 |
| `get_task`        | `tasks:read`  | 按 `taskId` 获取单条任务完整详情                                            |
| `list_lists`      | `tasks:read`  | 列出所有活跃清单（含收集箱）及文件夹                                        |
| `list_tags`       | `tasks:read`  | 列出所有活跃标签                                                            |
| `list_habits`     | `tasks:read`  | 列出所有活跃习惯及近期打卡记录                                              |
| `create_task`     | `tasks:write` | 通过结构化字段或双语 NLP `quickAddText` 创建任务                            |
| `update_task`     | `tasks:write` | 更新任务标题、备注、排期、重复规则、标签或提醒                              |
| `complete_task`   | `tasks:write` | 完成任务（重复任务自动推进至下一周期）或重新打开                            |
| `delete_task`     | `tasks:write` | 软删除任务至回收站或从回收站恢复                                            |
| `manage_subtasks` | `tasks:write` | 添加、修改、切换或删除子任务                                                |
| `create_list`     | `tasks:write` | 创建自定义任务清单                                                          |
| `log_habit`       | `tasks:write` | 记录或更新指定日期的习惯打卡状态（`done` / `skipped`）                      |

#### 资源列表（Resources）

- `enaga://agenda/today` — 逾期任务、今日到期任务与活跃习惯
- `enaga://tasks/inbox` — 收集箱中的活跃任务
- `enaga://lists` — 所有活跃自定义清单与文件夹
- `enaga://tags` — 所有活跃标签
- `enaga://habits` — 所有活跃习惯及近期打卡日志

</details>

---

## 目录结构与技术栈

```text
enaga/
├── src/        # React 19 SPA、Dexie IndexedDB 层、NLP/农历引擎、视图与 PWA SW
├── worker/     # Cloudflare Worker（Google OAuth 代理、推送 DO、MCP OAuth 2.1 服务）
├── public/     # 静态资源、应用图标、_headers、隐私政策与服务条款页面
├── tests/      # Vitest 单元测试与 Playwright E2E 测试
└── docs/       # 架构规范、设计系统与发布检查清单
```

- **前端**：React 19、TypeScript 7、Vite、Tailwind CSS v4、Radix UI、Motion、Zustand、Dexie.js、`@dnd-kit`、`lunar-typescript`
- **边缘计算与存储**：Cloudflare Workers、SQLite Durable Objects（`UserPushScheduler`、`McpOAuthStore`）、Web Crypto API、Google Drive REST API v3
- **工程质量**：`oxfmt`、`oxlint`、Vitest、Playwright、`wrangler`

---

## 开源协议

本项目基于 [MIT License](./LICENSE) 开源。

> **免责声明**：Enaga 是一个独立的开源项目，与任何商业任务管理服务不存在隶属、背书或关联关系。
