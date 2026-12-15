<p align="center">
  <img src="public/icons/favicon.svg" width="96" height="96" alt="Enaga icon" />
</p>

<h1 align="center">Enaga</h1>

<p align="center">
  <strong>Local-first personal task manager &amp; productivity PWA</strong><br />
  IndexedDB speed · Google Drive sync · Zero third-party database · Built-in Remote MCP Server (OAuth 2.1)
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
  <strong>English</strong> · <a href="./README.zh-CN.md">简体中文</a>
  <br />
  <a href="#why-enaga">Why Enaga</a> ·
  <a href="#key-features">Features</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#quick-start">Quick Start</a> ·
  <a href="#self-hosting-cloudflare-workers">Self-Hosting</a> ·
  <a href="#remote-mcp-server-oauth-21">MCP Server</a>
</p>

---

## Why Enaga

Named after the Japanese long-tailed tit (_Aegithalos caudatus_), **Enaga** is an open-source, offline-first personal task and time management web app crafted for both desktop (macOS / Windows / Linux PWA) and mobile (iOS Safari standalone PWA).

- **Your Data Stays Yours**: All tasks, lists, habits, and focus sessions live in local **IndexedDB** (`Dexie.js`) for instant `<5ms` interactions and optionally sync directly to your own **Google Drive** (`Enaga/` folder via minimal `drive.file` scope) — zero third-party backend database.
- **Offline-First PWA**: Full Workbox service worker precaching, Launch Queue support, and mobile gesture ergonomics (swipe actions, bottom sheets, pull-to-sync).
- **Bilingual NLP & Chinese Lunar Calendar**: Inline Chinese/English task parsing plus native lunar date picking, lunar annotations on calendar views, and solar/lunar recurring rules (including leap months).
- **AI-Ready via Remote MCP**: Built-in Streamable HTTP `/mcp` server secured by OAuth 2.1 (PKCE `S256`, Dynamic Client Registration, CIMD, and refresh token rotation) so AI assistants can read and organize your tasks safely.
- **Multi-Channel Reminders**: Optional Cloudflare Durable Object alarm scheduler supporting Web Push (VAPID), Bark, and custom Webhooks with quiet hours and notification snooze.

---

## Key Features

### Task Management & Smart Views

- **Smart Views**: `Inbox`, `Today` (with dedicated `Overdue` section), `Next 7 Days`, `All`, `Completed`, and `Trash`.
- **Rich Organization**: Custom folders and lists, color tags, priorities (`None` / `Low` / `Medium` / `High`), nested subtasks, pinned tasks, and drag-and-drop reordering across groups.
- **Flexible Recurrence**: Daily, weekly, monthly, and yearly repeat rules anchored on schedule or completion, supporting both **Gregorian (Solar)** and **Chinese Lunar** calendars (including leap-month handling).
- **Cloud Sync & Rolling Snapshots**: Field-level Last-Write-Wins (LWW) merge syncing `state-active.json`, yearly `archive-YYYY.json`, and 7-day rolling `backups/` in Google Drive, plus manual JSON import/export.

### Bilingual NLP Quick-Add & Batch Scheduling

Type natural language inline — dates, times, priorities (`!high` / `!1..3`), tags (`#tag`), lists (`~list`), and repeat rules are parsed on the fly, along with clipboard batch schedule parsing:

```text
明天下午3点交周报 !high #工作 ~Work
每年农历五月初五 端午节筹备
tomorrow 9am Standup !2 #team every weekday
```

### Extended Productivity Views

| View                  | Capabilities                                                                                                                  |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| **Calendar**          | Month, Week, and Day timeline views with drag-to-schedule, duration sizing, unscheduled drawer, and Chinese lunar annotations |
| **Eisenhower Matrix** | Four-quadrant urgency/importance board with quick completion and priority triage                                              |
| **Pomodoro Focus**    | Circular focus timer, session stats, task binding, and built-in Web Audio white noise                                         |
| **Habit Tracker**     | Daily check-ins, streak tracking, custom icons, and activity heatmaps                                                         |

### Multi-Channel Reminders & Privacy by Design

- **Serverless Alarm Scheduling**: `UserPushScheduler` Durable Object schedules due reminders and delivers via **Web Push (RFC 8291 / VAPID)**, **Bark**, or **HTTPS Webhooks**, honoring per-user quiet hours and interactive snooze tokens.
- **Security Hardening**: AES-256-GCM encrypted `HttpOnly` `__Secure-` session cookies, enforced `Content-Security-Policy` headers, strict HTTPS-only SSRF guards blocking private/reserved hosts on outbound requests, rate-limited OAuth registration, and zero analytics or telemetry.

---

## Architecture

```mermaid
flowchart LR
  Browser["Browser PWA (React 19 + Dexie IndexedDB + SW)"]
  Worker["Cloudflare Worker (/api/auth, /api/push, /mcp, /oauth)"]
  PushDO["Durable Object: UserPushScheduler"]
  OAuthDO["Durable Object: McpOAuthStore"]
  Drive["Google Drive (Enaga/ snapshots & rolling backups)"]
  Channels["Web Push / Bark / HTTPS Webhook"]
  Agent["AI Agent (MCP Client via OAuth 2.1)"]

  Browser <-->|"OAuth PKCE & Push Sync"| Worker
  Browser <-->|"Direct drive.file Sync"| Drive
  Worker <--> PushDO
  Worker <--> OAuthDO
  PushDO -->|"Alarms & Notifications"| Channels
  Agent <-->|"Streamable HTTP /mcp + Bearer Token"| Worker
  Worker <-->|"drive.file Proxy for MCP"| Drive
```

---

## Keyboard Shortcuts

<details>
<summary>View supported desktop keyboard shortcuts</summary>

| Shortcut               | Action                                                 |
| ---------------------- | ------------------------------------------------------ |
| `Cmd/Ctrl + K`         | Open global search                                     |
| `Cmd/Ctrl + ,`         | Open settings                                          |
| `N` or `Q`             | Focus Quick-Add input                                  |
| `J` / `↓`              | Move task selection down                               |
| `K` / `↑`              | Move task selection up                                 |
| `Space` or `X`         | Toggle task completion                                 |
| `0` / `1` / `2` / `3`  | Set task priority (`None` / `Low` / `Medium` / `High`) |
| `T` / `M`              | Reschedule selected task to Today / Tomorrow           |
| `Backspace` / `Delete` | Delete selected task                                   |
| `?`                    | Open keyboard & user guide                             |
| `Esc`                  | Close modal / cancel                                   |

</details>

---

## Quick Start

### Prerequisites

- **Node.js** 22.19+
- **pnpm** (`packageManager`: `pnpm@12.23.0`)

### Local Development

```bash
pnpm install --frozen-lockfile
pnpm dev
```

### Verification Commands

```bash
pnpm format:check   # Check formatting (oxfmt)
pnpm lint           # Lint with zero warnings (oxlint)
pnpm check:size     # Enforce stylesheet line-count limits (JS/TS checked by oxlint)
pnpm typecheck      # Type-check with TypeScript 7 (tsc)
pnpm test:unit      # Run Vitest unit suite
pnpm test:e2e       # Run Playwright E2E suite
pnpm build          # Build production frontend & service worker
pnpm worker:check   # Dry-run Cloudflare Worker bundle
pnpm verify         # Run the full verification pipeline
```

---

## Self-Hosting (Cloudflare Workers)

Enaga runs smoothly as a static local-first app out of the box. To enable cross-device Google Drive sync, remote MCP access, and background push reminders, deploy the bundled Cloudflare Worker.

### 1. Configure Google Cloud OAuth

1. Enable the **Google Drive API** in Google Cloud Console.
2. Configure your OAuth Consent Screen with these scopes:
   - `https://www.googleapis.com/auth/drive.file`
   - `openid`
   - `email`
   - `profile`
3. Create a **Web Application** OAuth 2.0 Client ID and add `https://<your-worker-domain>/api/auth/callback` to **Authorized redirect URIs**.

### 2. Configure Worker Secrets

Generate a 32-byte encryption key and upload secrets via Wrangler (never commit secrets into the repository):

```bash
openssl rand -base64 32
pnpm exec wrangler secret put GOOGLE_CLIENT_ID
pnpm exec wrangler secret put GOOGLE_CLIENT_SECRET
pnpm exec wrangler secret put COOKIE_ENCRYPTION_KEY
```

<details>
<summary>All supported Worker environment variables</summary>

| Variable                    | Required                | Description                                                                     |
| --------------------------- | ----------------------- | ------------------------------------------------------------------------------- |
| `GOOGLE_CLIENT_ID`          | Yes (for Sync/MCP)      | Google OAuth 2.0 Client ID                                                      |
| `GOOGLE_CLIENT_SECRET`      | Yes (for Sync/MCP)      | Google OAuth 2.0 Client Secret                                                  |
| `COOKIE_ENCRYPTION_KEY`     | Yes (for Sync/MCP/Push) | Base64-encoded 32-byte AES-256-GCM key                                          |
| `GOOGLE_OAUTH_REDIRECT_URI` | Optional                | Explicit OAuth callback URL override (defaults to `<origin>/api/auth/callback`) |
| `VAPID_PUBLIC_KEY`          | Optional (Web Push)     | P-256 VAPID public key (base64url)                                              |
| `VAPID_PRIVATE_KEY`         | Optional (Web Push)     | P-256 VAPID private key (base64url)                                             |
| `VAPID_SUBJECT`             | Optional (Web Push)     | VAPID contact URI (`mailto:...` or `https://...`)                               |

</details>

### 3. Deploy

```bash
pnpm build && pnpm exec wrangler deploy
```

> **Tip**: Copy `wrangler.jsonc` to a gitignored `wrangler.local.jsonc` if you want to keep your personal `account_id` and custom domain out of version control, then deploy with `pnpm deploy:local`.

---

## Remote MCP Server (OAuth 2.1)

Enaga exposes a remote Streamable HTTP [Model Context Protocol](https://modelcontextprotocol.io/) endpoint at `https://<your-worker-domain>/mcp`, backed by OAuth 2.1 (`S256` PKCE, RFC 9728 / RFC 8414 metadata discovery, RFC 7591 Dynamic Client Registration, Client ID Metadata Documents, refresh token rotation, and RFC 7009 revocation) using your Google OAuth credentials.

- **Endpoint**: `https://<your-worker-domain>/mcp`
- **Scopes**: `tasks:read`, `tasks:write`
- **Agent Skill**: Install [`skills/enaga/SKILL.md`](./skills/enaga/SKILL.md) to give AI agents Enaga's bilingual NLP, Chinese lunar recurrence, and daily briefing workflows.

<details>
<summary>View all 13 MCP tools &amp; 5 MCP resources</summary>

#### Tools

| Tool              | Scope         | Description                                                                      |
| ----------------- | ------------- | -------------------------------------------------------------------------------- |
| `get_agenda`      | `tasks:read`  | Today agenda summary (overdue, due today, inbox count, active habits)            |
| `list_tasks`      | `tasks:read`  | Filter tasks by `view`, `listId`, `tag`, `priority`, `query`, `date`, or `limit` |
| `get_task`        | `tasks:read`  | Fetch full details of a task by `taskId`                                         |
| `list_lists`      | `tasks:read`  | List active task lists (including inbox) and folders                             |
| `list_tags`       | `tasks:read`  | List all active tags                                                             |
| `list_habits`     | `tasks:read`  | List active habits and recent check-in logs                                      |
| `create_task`     | `tasks:write` | Create a task via structured fields or bilingual NLP `quickAddText`              |
| `update_task`     | `tasks:write` | Update fields, schedule, repeat rule, tags, or reminders on a task               |
| `complete_task`   | `tasks:write` | Complete (advancing recurring occurrences) or reopen a task                      |
| `delete_task`     | `tasks:write` | Soft-delete a task to Trash or restore it                                        |
| `manage_subtasks` | `tasks:write` | Add, update, toggle, or delete subtasks                                          |
| `create_list`     | `tasks:write` | Create a custom task list                                                        |
| `log_habit`       | `tasks:write` | Record or update a habit check-in (`done` / `skipped`)                           |

#### Resources

- `enaga://agenda/today` — Overdue tasks, tasks due today, and active habits
- `enaga://tasks/inbox` — Active tasks in Inbox
- `enaga://lists` — All active custom lists and folders
- `enaga://tags` — All active tags
- `enaga://habits` — All active habits and recent logs

</details>

---

## Project Structure & Tech Stack

```text
enaga/
├── src/        # React 19 SPA, Dexie IndexedDB layer, NLP/lunar engines, views & PWA SW
├── worker/     # Cloudflare Worker (Google OAuth proxy, Push Durable Object, MCP OAuth 2.1 server)
├── public/     # Static assets, icons, _headers, privacy & terms pages
├── tests/      # Vitest unit tests & Playwright E2E specs
└── docs/       # Architecture spec, design system & release checklist
```

- **Frontend**: React 19, TypeScript 7, Vite, Tailwind CSS v4, Radix UI, Motion, Zustand, Dexie.js, `@dnd-kit`, `lunar-typescript`
- **Edge & Storage**: Cloudflare Workers, SQLite-backed Durable Objects (`UserPushScheduler`, `McpOAuthStore`), Web Crypto API, Google Drive REST API v3
- **Quality**: `oxfmt`, `oxlint`, Vitest, Playwright, `wrangler`

---

## License

This project is licensed under the [MIT License](./LICENSE).

> **Disclaimer**: Enaga is an independent open-source project and is not affiliated with, endorsed by, or connected to any commercial task management service.
