---
name: enaga
description: Manage personal tasks, daily agenda, lists, tags, Chinese lunar reminders, and habits via the Enaga MCP server. Use whenever the user asks about today's schedule, overdue tasks, inbox triage, adding/updating/completing tasks, solar or lunar recurring reminders, or logging habits.
---

# Enaga Task & Time Assistant

Use this skill when interacting with the user's **Enaga** workspace through MCP.

## Tool Naming

Depending on how the client connects, tool names appear either directly (`get_agenda`, `create_task`) or prefixed when routed through a hub such as Magpie (`enaga__get_agenda`, `enaga__create_task`). Map each tool name below to the matching MCP tool in the current session.

## Default Read Strategy

1. **Start daily briefings with `get_agenda`**: One call returns `date`, `timeZone`, `overdueCount`, `dueTodayCount`, `upcomingCount`, `inboxCount`, sorted `overdue` and `dueToday` tasks, and active `habits` with `todayStatus`.
2. **Trust timezone inference unless overridden**: `get_agenda`, `list_tasks`, `list_habits`, `create_task`, and `log_habit` automatically infer the user's IANA timezone (e.g. `Asia/Shanghai`) from recent tasks when `date` or `timeZone` is omitted. Only pass explicit `date` (`YYYY-MM-DD`) or `timeZone` when the user asks about a different day or timezone.
3. **Avoid extra lookup calls**: `list_tasks`, `update_task`, and `create_task` accept `listName` directly (including `Inbox` / `收集箱`), and `log_habit` accepts `habitName` directly. Call `list_lists` / `list_tags` only when browsing available categories or checking exact colors/folders.

## Creating Tasks (`create_task`)

- **Prefer `quickAddText` for natural-language requests** (supports bilingual Chinese/English dates, times, priorities `!high` / `!1..3`, tags `#tag`, lists `~list`, and repeat phrases):
  - `明天下午3点交周报 !high #工作 ~Work`
  - `每年农历五月初五 端午节筹备`
  - `tomorrow 9am Standup !2 #team every weekday`
- **Use structured fields** when setting long notes (`content`), `subtasks`, custom `reminders` (minutes before due time), or an explicit `repeatRule`.
- **Chinese Lunar repeat template** (pass inside `repeatRule`):
  ```json
  {
    "freq": "YEARLY",
    "interval": 1,
    "calendar": "LUNAR",
    "lunarMonth": 5,
    "lunarDay": 5,
    "lunarIsLeapMonth": false,
    "anchor": "SCHEDULE"
  }
  ```
  Use `"freq": "MONTHLY"` when repeating every lunar month (with `lunarDay`, or `-1` for the last day of the lunar month).

## Core Workflows

### 1. Daily Agenda Briefing

Call `get_agenda` and present a concise structured summary:

1. **Overdue** (highlight urgent or pinned items first)
2. **Due Today — Timed** (chronological by `dueTime`)
3. **Due Today — All-Day**
4. **Habits** (pending vs `done` / `skipped`)
5. **Backlog**: note `upcomingCount` (next 7 days) and `inboxCount` if non-zero.

### 2. Inbox Triage

Call `list_tasks({ view: "inbox" })`. Propose concrete `dueDate`, `listName`, `priority`, or `tags` groupings, and apply changes via `update_task` after the user confirms.

### 3. Habit Check-ins

Call `log_habit({ habitName, status: "done" | "skipped" })` (omit `date` for today unless logging a past date).

## Safety & Mutation Rules

- **Confirm destructive batches**: `delete_task` soft-deletes a task to Trash (`restore: true` recovers it). Always confirm before deleting multiple tasks.
- **Recurring completions**: `complete_task` on a repeating task completes the current occurrence and automatically creates `nextTask`. Always mention the next scheduled date when `nextTask` is returned.
- **Keep edits focused**: Use `manage_subtasks` for checklist edits rather than rewriting the whole task, and preserve existing notes or tags when updating unrelated fields.
