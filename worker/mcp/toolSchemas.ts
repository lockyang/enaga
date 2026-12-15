import type { McpResourceDefinition, McpToolDefinition } from './oauthTypes';

const REPEAT_RULE_SCHEMA = {
  type: 'object',
  properties: {
    freq: { type: 'string', enum: ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'] },
    interval: { type: 'integer', minimum: 1 },
    calendar: { type: 'string', enum: ['SOLAR', 'LUNAR'] },
    byWeekday: { type: 'array', items: { type: 'integer', minimum: 0, maximum: 6 } },
    byMonthDay: { type: 'integer', minimum: -1, maximum: 31 },
    lunarMonth: { type: 'integer', minimum: 1, maximum: 12 },
    lunarDay: { type: 'integer', minimum: -1, maximum: 30 },
    lunarIsLeapMonth: { type: 'boolean' },
    anchor: { type: 'string', enum: ['SCHEDULE', 'COMPLETION'] },
    endDate: { type: ['string', 'null'] },
    maxCount: { type: ['integer', 'null'], minimum: 1 },
  },
  required: ['freq', 'interval', 'anchor'],
};

export const MCP_TOOLS: readonly McpToolDefinition[] = [
  {
    name: 'get_agenda',
    description:
      'Get today agenda summary including overdue tasks, due today tasks, upcoming 7-day count, inbox count, and active habits with todayStatus.',
    requiredScope: 'tasks:read',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    inputSchema: {
      type: 'object',
      properties: {
        date: {
          type: 'string',
          description:
            'Optional YYYY-MM-DD reference date (defaults to today in the user inferred timezone).',
        },
        timeZone: {
          type: 'string',
          description: 'Optional IANA timezone override (e.g. Asia/Shanghai).',
        },
      },
    },
  },
  {
    name: 'list_tasks',
    description:
      'List tasks sorted by pin/due/priority with filters such as view (inbox/today/next7/all/completed/trash), listId, listName, tag, priority, query, or limit.',
    requiredScope: 'tasks:read',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    inputSchema: {
      type: 'object',
      properties: {
        view: {
          type: 'string',
          enum: ['inbox', 'today', 'next7', 'all', 'completed', 'trash'],
        },
        listId: { type: 'string' },
        listName: {
          type: 'string',
          description: 'Case-insensitive list name (supports Inbox / 收集箱).',
        },
        tag: { type: 'string', description: 'Tag ID or tag name.' },
        priority: { type: 'integer', enum: [0, 1, 2, 3] },
        query: {
          type: 'string',
          description: 'Case-insensitive substring search across title/content.',
        },
        date: { type: 'string', description: 'Optional YYYY-MM-DD date anchor for today/next7.' },
        timeZone: { type: 'string', description: 'Optional IANA timezone override.' },
        limit: { type: 'integer', minimum: 1, maximum: 200 },
      },
    },
  },
  {
    name: 'get_task',
    description: 'Get full details of a single task by ID.',
    requiredScope: 'tasks:read',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    inputSchema: {
      type: 'object',
      properties: { taskId: { type: 'string' } },
      required: ['taskId'],
    },
  },
  {
    name: 'list_lists',
    description: 'List all active lists (including built-in inbox) and folders.',
    requiredScope: 'tasks:read',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'list_tags',
    description: 'List all active tags.',
    requiredScope: 'tasks:read',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'list_habits',
    description: 'List active habits with todayStatus and recent completion logs.',
    requiredScope: 'tasks:read',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    inputSchema: {
      type: 'object',
      properties: {
        date: { type: 'string', description: 'Optional YYYY-MM-DD date to compute todayStatus.' },
        timeZone: { type: 'string', description: 'Optional IANA timezone override.' },
      },
    },
  },
  {
    name: 'create_task',
    description:
      'Create a new task using structured fields or bilingual NLP quickAddText (e.g. "明天下午3点交报告 !high #工作 ~Work").',
    requiredScope: 'tasks:write',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    inputSchema: {
      type: 'object',
      properties: {
        quickAddText: { type: 'string' },
        title: { type: 'string' },
        content: { type: 'string' },
        listId: { type: 'string' },
        listName: { type: 'string' },
        priority: { type: 'integer', enum: [0, 1, 2, 3] },
        startDate: { type: ['string', 'null'] },
        dueDate: { type: ['string', 'null'], description: 'YYYY-MM-DD' },
        dueTime: { type: ['string', 'null'], description: 'HH:MM (24h)' },
        isAllDay: { type: 'boolean' },
        timeZone: { type: 'string' },
        repeatRule: { ...REPEAT_RULE_SCHEMA, type: ['object', 'null'] },
        tags: { type: 'array', items: { type: 'string' } },
        reminders: { type: 'array', items: { type: 'integer', minimum: 0 } },
        subtasks: {
          type: 'array',
          items: {
            type: 'object',
            properties: { title: { type: 'string' }, completed: { type: 'boolean' } },
            required: ['title'],
          },
        },
        isPinned: { type: 'boolean' },
      },
    },
  },
  {
    name: 'update_task',
    description: 'Update fields on an existing active task.',
    requiredScope: 'tasks:write',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string' },
        listId: { type: 'string' },
        listName: {
          type: 'string',
          description: 'Optional list name (supports Inbox / 收集箱) when listId is omitted.',
        },
        title: { type: 'string' },
        content: { type: 'string' },
        priority: { type: 'integer', enum: [0, 1, 2, 3] },
        startDate: { type: ['string', 'null'] },
        dueDate: { type: ['string', 'null'] },
        dueTime: { type: ['string', 'null'] },
        isAllDay: { type: 'boolean' },
        timeZone: { type: 'string' },
        repeatRule: { ...REPEAT_RULE_SCHEMA, type: ['object', 'null'] },
        tags: { type: 'array', items: { type: 'string' } },
        reminders: { type: 'array', items: { type: 'integer', minimum: 0 } },
        isPinned: { type: 'boolean' },
      },
      required: ['taskId'],
    },
  },
  {
    name: 'complete_task',
    description:
      'Mark a task completed (advancing recurring tasks to their next occurrence) or reopen it.',
    requiredScope: 'tasks:write',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string' },
        completed: { type: 'boolean', description: 'Defaults to true; pass false to reopen.' },
      },
      required: ['taskId'],
    },
  },
  {
    name: 'delete_task',
    description: 'Soft-delete a task to Trash, or restore it when restore=true.',
    requiredScope: 'tasks:write',
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string' },
        restore: { type: 'boolean' },
      },
      required: ['taskId'],
    },
  },
  {
    name: 'manage_subtasks',
    description: 'Add, update, toggle, or delete a subtask inside a task.',
    requiredScope: 'tasks:write',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string' },
        action: { type: 'string', enum: ['add', 'update', 'toggle', 'delete'] },
        subtaskId: { type: 'string' },
        title: { type: 'string' },
        completed: { type: 'boolean' },
      },
      required: ['taskId', 'action'],
    },
  },
  {
    name: 'create_list',
    description: 'Create a custom task list.',
    requiredScope: 'tasks:write',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        color: { type: 'string' },
        icon: { type: 'string' },
        sortBy: { type: 'string', enum: ['manual', 'dueDate', 'priority', 'title'] },
      },
      required: ['name'],
    },
  },
  {
    name: 'log_habit',
    description:
      'Record or update a habit check-in. Either habitId or habitName is required; date defaults to today in the user inferred timezone.',
    requiredScope: 'tasks:write',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    inputSchema: {
      type: 'object',
      properties: {
        habitId: { type: 'string' },
        habitName: {
          type: 'string',
          description: 'Case-insensitive habit name when habitId is omitted.',
        },
        date: {
          type: 'string',
          description: 'Optional YYYY-MM-DD (defaults to user local today).',
        },
        timeZone: { type: 'string', description: 'Optional IANA timezone override.' },
        status: { type: 'string', enum: ['done', 'skipped'] },
        note: { type: 'string' },
      },
    },
  },
];

export const MCP_RESOURCES: readonly McpResourceDefinition[] = [
  {
    uri: 'enaga://agenda/today',
    name: 'Today Agenda',
    description: 'Overdue tasks, tasks due today, and active habits.',
    mimeType: 'application/json',
  },
  {
    uri: 'enaga://tasks/inbox',
    name: 'Inbox Tasks',
    description: 'Active tasks in the Inbox list.',
    mimeType: 'application/json',
  },
  {
    uri: 'enaga://lists',
    name: 'Task Lists',
    description: 'All active custom lists and folders.',
    mimeType: 'application/json',
  },
  {
    uri: 'enaga://tags',
    name: 'Task Tags',
    description: 'All active tags.',
    mimeType: 'application/json',
  },
  {
    uri: 'enaga://habits',
    name: 'Habits',
    description: 'All active habits and recent check-in logs.',
    mimeType: 'application/json',
  },
];
