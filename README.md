<p align="center">
  <img src="public/icons/favicon.svg" width="96" height="96" alt="Enaga icon" />
</p>

<h1 align="center">Enaga</h1>

<p align="center">
  Local-first personal task manager &amp; productivity PWA with Google Drive sync, zero third-party backend database, and self-hosted Cloudflare Workers auth/push support.
</p>

## Overview

**Enaga** (named after the long-tailed tit, _Aegithalos caudatus_) is an open-source, offline-first personal task and time management web app designed for both desktop (macOS/Windows/Linux PWA) and mobile (iOS Safari standalone PWA).

Your tasks, lists, habits, and focus sessions stay in local **IndexedDB** (`Dexie.js`) for instant `<5ms` responsiveness, and optionally sync across devices directly to your own **Google Drive** (`Enaga/` folder via minimal `drive.file` scope) with field-level LWW conflict resolution.

## Key Features

- **Local-First & Offline-Ready**: Full PWA support with Workbox precaching and local IndexedDB storage (`enaga_db`).
- **Smart Lists & Organization**: Inbox, Today (with Overdue section), Next 7 Days, All, Completed, Trash, custom folders/lists, tags, priorities, subtasks, and RRULE recurring tasks.
- **Bilingual NLP Quick-Add**: Parse dates, times, priorities (`!high` / `!1..3`), tags (`#tag`), lists (`~list`), and repeat rules inline in Chinese and English, including batch schedule parsing.
- **Extended Productivity Views**: Eisenhower Matrix, Calendar (Month / Week / Day), Pomodoro Focus Timer (with optional Web Audio white noise), and Habit Tracking with heatmaps.
- **Zero-Database Cloud Sync**: Stateless Cloudflare Worker handles Google OAuth PKCE + AES-256-GCM encrypted `HttpOnly` refresh cookies while storing snapshots (`state-active.json`, yearly `archive-YYYY.json`, and 7-day rolling `backups/`) directly in your Google Drive.
- **Remote MCP Server (OAuth 2.1)**: Streamable HTTP `/mcp` endpoint with OAuth 2.1 + PKCE (`S256`), Dynamic Client Registration, Client ID Metadata Documents (CIMD), and refresh token rotation for AI agents.
- **Optional Multi-Channel Reminders**: Cloudflare Durable Object scheduler supporting Web Push (VAPID), Bark, and custom Webhooks with quiet hours.

## Tech Stack

- **Frontend**: React 19, TypeScript (`tsgo`), Vite, Tailwind CSS, Radix UI (`shadcn/ui`), Motion, Zustand, Dexie.js
- **Backend / Edge**: Cloudflare Workers, Durable Objects (SQLite-backed), Web Crypto API
- **Quality & Testing**: `oxfmt`, `oxlint`, `tsgo`, Vitest, Playwright

## Local Development

```bash
pnpm install --frozen-lockfile
pnpm dev
```

### Verification Commands

```bash
pnpm format:check
pnpm lint
pnpm check:size
pnpm typecheck
pnpm test:unit
pnpm build
```

## Self-Hosting (Cloudflare Workers + Google Drive Sync)

1. **Configure Google Cloud OAuth**:
   - Enable the **Google Drive API** in Google Cloud Console.
   - Configure an OAuth Consent Screen with scopes: `https://www.googleapis.com/auth/drive.file`, `openid`, `email`, `profile`.
   - Create a Web Application OAuth 2.0 Client ID and add `https://<your-worker-domain>/api/auth/callback` to **Authorized redirect URIs**.

2. **Deploy to Cloudflare Workers**:
   - Optionally configure a custom domain in `wrangler.jsonc`.
   - Set required Worker secrets:
     ```bash
     openssl rand -base64 32 # generate COOKIE_ENCRYPTION_KEY
     pnpm exec wrangler secret put GOOGLE_CLIENT_ID
     pnpm exec wrangler secret put GOOGLE_CLIENT_SECRET
     pnpm exec wrangler secret put COOKIE_ENCRYPTION_KEY
     ```
   - _(Optional)_ Configure Web Push VAPID keys (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`).
   - Build and deploy:
     ```bash
     pnpm build && pnpm exec wrangler deploy
     ```

## Remote MCP Server (OAuth 2.1 for AI Agents)

Enaga exposes a remote Streamable HTTP [Model Context Protocol](https://modelcontextprotocol.io/) endpoint at `https://<your-worker-domain>/mcp` backed by OAuth 2.1 (PKCE `S256`, RFC 9728 / RFC 8414 discovery, RFC 7591 Dynamic Client Registration, CIMD, refresh token rotation, and RFC 7009 revocation) using the same Google OAuth credentials and `COOKIE_ENCRYPTION_KEY`:

- **Endpoint**: `https://<your-worker-domain>/mcp`
- **Scopes**: `tasks:read`, `tasks:write`
- **Read tools**: `get_agenda`, `list_tasks`, `get_task`, `list_lists`, `list_tags`, `list_habits`
- **Write tools**: `create_task` (supports structured fields and bilingual NLP `quickAddText`), `update_task`, `complete_task`, `delete_task`, `manage_subtasks`, `create_list`, `log_habit`

## License

This project is licensed under the [MIT License](./LICENSE).

> **Disclaimer**: Enaga is an independent open-source project and is not affiliated with, endorsed by, or connected to any commercial task management service.
