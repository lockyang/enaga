import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { describe, expect, it, vi } from 'vitest';
import { mergeSnapshots } from '../../src/core/merge';
import type { DriveActiveSnapshot } from '../../src/core/types';
import { InMemoryDriveClient } from '../../src/sync/driveClient';
import { encryptJson } from '../../worker/crypto';
import { McpOAuthStore } from '../../worker/index';
import { createEmptySnapshot, createUserDriveClient } from '../../worker/mcp/driveBridge';
import { handleMcpRequest } from '../../worker/mcp/handler';
import { MCP_ACCESS_TOKEN_PREFIX, type McpAccessTokenPayload } from '../../worker/mcp/oauthTypes';
import { executeMcpTool } from '../../worker/mcp/tools';
import type { Env } from '../../worker/types';

const TEST_SECRET = btoa(
  String.fromCharCode(...Array.from({ length: 32 }, (_, idx) => (idx * 7 + 3) % 256)),
);

async function setupMcpTestHarness() {
  const db = new DatabaseSync(':memory:');
  const sqlMock: SqlStorage = {
    exec<T extends Record<string, SqlStorageValue>>(query: string, ...bindings: unknown[]) {
      const trimmed = query.trim();
      const sqlParams = bindings as SQLInputValue[];
      if (/^SELECT\b/i.test(trimmed)) {
        const rows = db.prepare(trimmed).all(...sqlParams) as T[];
        let idx = 0;
        return {
          toArray: () => rows,
          one: () => rows[0] as T,
          next: () =>
            idx < rows.length
              ? { done: false as const, value: rows[idx++] as T }
              : { done: true as const },
          raw: () => [][Symbol.iterator](),
          columnNames: [],
          rowsRead: rows.length,
          rowsWritten: 0,
          [Symbol.iterator]: () => rows[Symbol.iterator](),
        } as unknown as SqlStorageCursor<T>;
      }
      if (sqlParams.length === 0) db.exec(trimmed);
      else db.prepare(trimmed).run(...sqlParams);
      return {
        toArray: () => [] as T[],
        one: () => {
          throw new Error('No rows');
        },
        next: () => ({ done: true as const }),
        raw: () => [][Symbol.iterator](),
        columnNames: [],
        rowsRead: 0,
        rowsWritten: 1,
        [Symbol.iterator]: () => [][Symbol.iterator](),
      } as unknown as SqlStorageCursor<T>;
    },
    databaseSize: 0,
    Cursor: Object as unknown as SqlStorage['Cursor'],
    Statement: Object as unknown as SqlStorage['Statement'],
  };

  const store = new McpOAuthStore({ storage: { sql: sqlMock } } as unknown as DurableObjectState);
  const namespace = {
    idFromName: (name: string) => ({ toString: () => name, name, equals: () => false }),
    get: () =>
      ({
        fetch: (input: RequestInfo | URL, init?: RequestInit) =>
          store.fetch(input instanceof Request ? input : new Request(input, init)),
      }) as unknown as DurableObjectStub,
  } as unknown as DurableObjectNamespace;

  const pushSyncCalls: unknown[] = [];
  const pushNamespace = {
    idFromName: (name: string) => ({ toString: () => name, name, equals: () => false }),
    get: () =>
      ({
        fetch: async (_url: string, init?: RequestInit) => {
          if (init?.body) pushSyncCalls.push(JSON.parse(String(init.body)));
          return new Response(JSON.stringify({ ok: true }), { status: 200 });
        },
      }) as unknown as DurableObjectStub,
  } as unknown as DurableObjectNamespace;

  const env: Env = {
    ASSETS: {
      fetch: vi.fn(async () => new Response('asset')),
      connect: vi.fn() as unknown as Fetcher['connect'],
    },
    COOKIE_ENCRYPTION_KEY: TEST_SECRET,
    MCP_OAUTH_STORE: namespace,
    PUSH_SCHEDULER: pushNamespace,
  };

  const now = Date.now();
  const grantId = 'grant-test-1';
  await store.fetch(
    new Request('https://mcp-oauth-store.internal/grants', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        grant: {
          grantId,
          clientId: 'enaga_test_client',
          userEmail: 'alice@example.com',
          scope: 'tasks:read tasks:write',
          resource: 'https://enaga.example.com/mcp',
          encryptedCredentials: 'enc',
          createdAt: now,
          revokedAt: null,
        },
        refreshTokenHash: 'rt-hash-1',
        refreshExpiresAt: now + 86_400_000,
      }),
    }),
  );

  const tokenPayload: McpAccessTokenPayload = {
    kind: 'mcp_access',
    grantId,
    clientId: 'enaga_test_client',
    user: { email: 'alice@example.com', name: 'Alice' },
    refreshToken: 'google-rt',
    scopes: ['tasks:read', 'tasks:write'],
    resource: 'https://enaga.example.com/mcp',
    iat: now,
    exp: now + 3_600_000,
  };
  const accessToken = `${MCP_ACCESS_TOKEN_PREFIX}${await encryptJson(tokenPayload, TEST_SECRET)}`;
  const driveClient = new InMemoryDriveClient();

  async function callMcp(body: unknown, method = 'POST') {
    return handleMcpRequest(
      new Request('https://enaga.example.com/mcp', {
        method,
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${accessToken}`,
        },
        ...(method === 'POST' ? { body: JSON.stringify(body) } : {}),
      }),
      env,
      fetch,
      () => driveClient,
    );
  }

  return { env, driveClient, callMcp, pushSyncCalls };
}

async function callTool<T>(
  callMcp: (body: unknown) => Promise<Response>,
  id: number,
  name: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  const res = await callMcp({
    jsonrpc: '2.0',
    id,
    method: 'tools/call',
    params: { name, arguments: args },
  });
  expect(res.status).toBe(200);
  const rpc = (await res.json()) as {
    result: { isError: boolean; structuredContent: T; content: Array<{ text: string }> };
  };
  expect(rpc.result.isError).toBe(false);
  return rpc.result.structuredContent;
}

describe('worker MCP tools and Streamable HTTP transport', () => {
  it('handles Streamable HTTP lifecycle (GET 405, DELETE 204, initialize, notifications, tools/list, resources)', async () => {
    const { callMcp } = await setupMcpTestHarness();

    const getRes = await callMcp(undefined, 'GET');
    expect(getRes.status).toBe(405);
    expect(getRes.headers.get('allow')).toBe('POST, DELETE, OPTIONS');

    const initRes = await callMcp({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'agent' } },
    });
    expect(initRes.status).toBe(200);
    expect(initRes.headers.get('mcp-protocol-version')).toBe('2025-06-18');
    expect(await initRes.json()).toMatchObject({
      jsonrpc: '2.0',
      id: 1,
      result: {
        protocolVersion: '2025-06-18',
        serverInfo: { name: 'enaga', version: '0.1.0' },
      },
    });

    const notifRes = await callMcp({ jsonrpc: '2.0', method: 'notifications/initialized' });
    expect(notifRes.status).toBe(202);

    const toolsRes = await callMcp({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const toolsData = (await toolsRes.json()) as { result: { tools: Array<{ name: string }> } };
    expect(toolsData.result.tools.map((t) => t.name)).toContain('create_task');
    expect(toolsData.result.tools.map((t) => t.name)).toContain('get_agenda');

    const resList = await callMcp({ jsonrpc: '2.0', id: 3, method: 'resources/list' });
    expect(
      ((await resList.json()) as { result: { resources: unknown[] } }).result.resources,
    ).toHaveLength(5);

    const readRes = await callMcp({
      jsonrpc: '2.0',
      id: 4,
      method: 'resources/read',
      params: { uri: 'enaga://lists' },
    });
    expect(readRes.status).toBe(200);

    const delRes = await callMcp(undefined, 'DELETE');
    expect(delRes.status).toBe(204);
  });

  it('creates, updates, completes repeating tasks, manages subtasks, lists, and habits, and merges cleanly', async () => {
    const { driveClient, callMcp, pushSyncCalls } = await setupMcpTestHarness();

    const createdList = await callTool<{ list: { id: string; name: string } }>(
      callMcp,
      1,
      'create_list',
      { name: 'Work', color: '#2563eb' },
    );
    expect(createdList.list.name).toBe('Work');

    const nlpCreated = await callTool<{
      task: {
        id: string;
        title: string;
        priority: number;
        listId: string;
        tags: string[];
        dueTime: string | null;
      };
    }>(callMcp, 2, 'create_task', {
      quickAddText: 'Submit Q4 report !high #finance ~Work 14:30',
    });
    expect(nlpCreated.task.title).toBe('Submit Q4 report');
    expect(nlpCreated.task.priority).toBe(3);
    expect(nlpCreated.task.listId).toBe(createdList.list.id);
    expect(nlpCreated.task.dueTime).toBe('14:30');
    expect(nlpCreated.task.tags).toHaveLength(1);
    expect(pushSyncCalls.length).toBeGreaterThan(0);

    // Retry transparently on Drive 412 revision conflict
    driveClient.injectFault('updateActiveSnapshot', 412, 1);
    const updated = await callTool<{ task: { id: string; priority: number; repeatRule: unknown } }>(
      callMcp,
      3,
      'update_task',
      {
        taskId: nlpCreated.task.id,
        dueDate: '2026-12-20',
        repeatRule: { freq: 'WEEKLY', interval: 1, anchor: 'SCHEDULE' },
      },
    );
    expect(updated.task.repeatRule).toBeTruthy();

    const subAdded = await callTool<{
      task: { subtasks: Array<{ id: string; title: string; completed: boolean }> };
    }>(callMcp, 4, 'manage_subtasks', {
      taskId: nlpCreated.task.id,
      action: 'add',
      title: 'Attach PDF',
    });
    expect(subAdded.task.subtasks).toHaveLength(1);
    const subId = subAdded.task.subtasks[0]!.id;

    const subToggled = await callTool<{ task: { subtasks: Array<{ completed: boolean }> } }>(
      callMcp,
      5,
      'manage_subtasks',
      { taskId: nlpCreated.task.id, action: 'toggle', subtaskId: subId },
    );
    expect(subToggled.task.subtasks[0]!.completed).toBe(true);

    const completed = await callTool<{
      task: { status: string };
      nextTask: { id: string; status: string; dueDate: string } | null;
    }>(callMcp, 6, 'complete_task', { taskId: nlpCreated.task.id });
    expect(completed.task.status).toBe('completed');
    expect(completed.nextTask?.dueDate).toBe('2026-12-27');

    const listed = await callTool<{ total: number; tasks: Array<{ id: string }> }>(
      callMcp,
      7,
      'list_tasks',
      { view: 'all', query: 'Q4 report' },
    );
    expect(listed.total).toBe(1);
    expect(listed.tasks[0]!.id).toBe(completed.nextTask!.id);

    await callTool(callMcp, 8, 'delete_task', { taskId: completed.nextTask!.id });
    const trash = await callTool<{ total: number }>(callMcp, 9, 'list_tasks', { view: 'trash' });
    expect(trash.total).toBe(1);

    await callTool(callMcp, 10, 'delete_task', { taskId: completed.nextTask!.id, restore: true });
    const agenda = await callTool<{ dueTodayCount: number }>(callMcp, 11, 'get_agenda', {
      date: '2026-12-27',
    });
    expect(agenda.dueTodayCount).toBe(1);

    // Seed a habit in Drive snapshot and log it via log_habit
    const folderId = await driveClient.ensureAppFolder();
    const meta = await driveClient.getActiveFileMeta(folderId);
    const loaded = await driveClient.readActiveSnapshot(meta!.id);
    const snapWithHabit: DriveActiveSnapshot = {
      ...loaded.data,
      habits: [
        {
          id: 'habit-read',
          name: 'Read 20m',
          icon: 'book',
          color: '#16a34a',
          frequency: 'daily',
          targetDays: [],
          targetCountPerWeek: 7,
          sortOrder: 'a0',
          archived: false,
          createdAt: 1000,
          updatedAt: 1000,
          deletedAt: null,
          restoredAt: null,
          fieldClock: {},
        },
      ],
    };
    await driveClient.updateActiveSnapshot(meta!.id, snapWithHabit, meta!.headRevisionId);

    const logged = await callTool<{ log: { habitId: string; status: string } }>(
      callMcp,
      12,
      'log_habit',
      { habitId: 'habit-read', date: '2026-12-20', status: 'done', note: 'Finished ch.1' },
    );
    expect(logged.log.status).toBe('done');

    // Verify remote MCP snapshot merges cleanly with a local web snapshot
    const finalRead = await driveClient.readActiveSnapshot(
      (await driveClient.getActiveFileMeta(folderId))!.id,
    );
    const localSnapshot = createEmptySnapshot(1000, 'browser-1');
    const merged = mergeSnapshots(localSnapshot, finalRead.data, { now: Date.now() });
    expect(merged.snapshot.tasks.some((t) => t.id === completed.nextTask!.id)).toBe(true);
    expect(merged.snapshot.lists.some((l) => l.name === 'Work')).toBe(true);
    expect(merged.snapshot.habitLogs).toHaveLength(1);
  });

  it('invokes injected native-style fetch without binding `this` to DriveClient', async () => {
    const strictFetch = function (
      this: unknown,
      input: RequestInfo | URL,
      init?: RequestInit,
    ): Promise<Response> {
      if (this !== undefined && this !== globalThis) {
        throw new TypeError('Illegal invocation');
      }
      const url = typeof input === 'string' ? input : input.toString();
      if (url === 'https://oauth2.googleapis.com/token') {
        expect(init?.method).toBe('POST');
        return Promise.resolve(
          new Response(JSON.stringify({ access_token: 'gtok-1', expires_in: 3600 }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ files: [{ id: 'folder-1', name: 'Enaga' }] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      );
    } as typeof fetch;

    const env: Env = {
      ASSETS: {
        fetch: vi.fn(async () => new Response('ok')),
        connect: vi.fn() as unknown as Fetcher['connect'],
      },
      GOOGLE_CLIENT_ID: 'cid',
      GOOGLE_CLIENT_SECRET: 'csec',
    };
    const auth = {
      grantId: 'grant-strict-fetch',
      clientId: 'client-1',
      user: { email: 'alice@example.com' },
      refreshToken: '1//rt',
      scopes: ['tasks:read'] as const,
      resource: 'https://enaga.example.com/mcp',
    };

    const client = createUserDriveClient(auth as never, env, strictFetch);
    await expect(client.ensureAppFolder()).resolves.toBe('folder-1');
  });

  it('infers user timezone, enriches listName/tagNames, sorts tasks, and supports listName/habitName conveniences', async () => {
    const driveClient = new InMemoryDriveClient();
    const env: Env = {
      ASSETS: {
        fetch: vi.fn(async () => new Response('ok')),
        connect: vi.fn() as unknown as Fetcher['connect'],
      },
    };
    const auth = {
      grantId: 'grant-tz',
      clientId: 'client-1',
      user: { email: 'alice@example.com' },
      refreshToken: '1//rt',
      scopes: ['tasks:read', 'tasks:write'] as const,
      resource: 'https://enaga.example.com/mcp',
    };

    const folderId = await driveClient.ensureAppFolder();
    const baseSnap = createEmptySnapshot(1000);
    baseSnap.lists.push({
      id: 'list-work',
      name: 'Work',
      folderId: null,
      color: '#3f74b8',
      icon: 'briefcase',
      sortOrder: 'a0',
      sortBy: 'manual',
      archived: false,
      createdAt: 1000,
      updatedAt: 1000,
      deletedAt: null,
      restoredAt: null,
      fieldClock: {},
    });
    baseSnap.tags.push({
      id: 'tag-urgent',
      name: 'Urgent',
      color: '#ef4444',
      sortOrder: 'a0',
      createdAt: 1000,
      updatedAt: 1000,
      deletedAt: null,
      restoredAt: null,
      fieldClock: {},
    });
    baseSnap.tasks.push(
      {
        id: 't-tz',
        listId: 'inbox',
        title: 'Early task',
        content: '',
        status: 'active',
        completedAt: null,
        priority: 1,
        startDate: null,
        dueDate: '2026-12-16',
        dueTime: '15:00',
        isAllDay: false,
        timeZone: 'Asia/Shanghai',
        repeatRule: null,
        tags: ['tag-urgent'],
        reminders: [30],
        subtasks: [],
        sortOrder: 'a1',
        isPinned: false,
        createdAt: 1000,
        updatedAt: 2000,
        deletedAt: null,
        restoredAt: null,
        fieldClock: {},
      },
      {
        id: 't-pinned',
        listId: 'list-work',
        title: 'Pinned later task',
        content: '',
        status: 'active',
        completedAt: null,
        priority: 0,
        startDate: null,
        dueDate: '2026-12-20',
        dueTime: null,
        isAllDay: true,
        timeZone: 'Asia/Shanghai',
        repeatRule: null,
        tags: [],
        reminders: [],
        subtasks: [],
        sortOrder: 'a2',
        isPinned: true,
        createdAt: 1000,
        updatedAt: 1500,
        deletedAt: null,
        restoredAt: null,
        fieldClock: {},
      },
    );
    baseSnap.habits.push({
      id: 'habit-jp',
      name: '日语学习',
      icon: 'book',
      color: '#4772FA',
      frequency: 'daily',
      targetDays: [0, 1, 2, 3, 4, 5, 6],
      targetCountPerWeek: 7,
      sortOrder: 'a0',
      archived: false,
      createdAt: 1000,
      updatedAt: 1000,
      deletedAt: null,
      restoredAt: null,
      fieldClock: {},
    });
    await driveClient.createActiveSnapshot(folderId, baseSnap);

    // 2026-12-15T19:00:00Z is 2026-12-16 03:00 in Asia/Shanghai
    const utcEvening = Date.UTC(2026, 11, 15, 19, 0, 0);
    const ctx = {
      auth: auth as never,
      env,
      origin: 'https://enaga.example.com',
      driveClient,
      now: utcEvening,
    };

    const agenda = (await executeMcpTool('get_agenda', {}, ctx)) as {
      date: string;
      timeZone: string;
      dueTodayCount: number;
      upcomingCount: number;
      dueToday: Array<{ listName: string; tagNames: string[] }>;
    };
    expect(agenda.date).toBe('2026-12-16');
    expect(agenda.timeZone).toBe('Asia/Shanghai');
    expect(agenda.dueTodayCount).toBe(1);
    expect(agenda.upcomingCount).toBe(1);
    expect(agenda.dueToday[0]?.listName).toBe('Inbox');
    expect(agenda.dueToday[0]?.tagNames).toEqual(['Urgent']);

    const created = (await executeMcpTool(
      'create_task',
      { quickAddText: '今天下午3点复盘' },
      ctx,
    )) as { task: { dueDate: string; dueTime: string; timeZone: string } };
    expect(created.task.dueDate).toBe('2026-12-16');
    expect(created.task.dueTime).toBe('15:00');
    expect(created.task.timeZone).toBe('Asia/Shanghai');

    const updated = (await executeMcpTool(
      'update_task',
      { taskId: 't-tz', listName: 'Work' },
      ctx,
    )) as { task: { listId: string; listName: string } };
    expect(updated.task.listId).toBe('list-work');
    expect(updated.task.listName).toBe('Work');

    const workTasks = (await executeMcpTool('list_tasks', { listName: 'work' }, ctx)) as {
      total: number;
      tasks: Array<{ id: string; isPinned: boolean }>;
    };
    expect(workTasks.total).toBe(2);
    expect(workTasks.tasks[0]?.id).toBe('t-pinned');

    const habitLog = (await executeMcpTool(
      'log_habit',
      { habitName: '日语学习', status: 'done' },
      ctx,
    )) as { log: { habitId: string; date: string; status: string } };
    expect(habitLog.log.habitId).toBe('habit-jp');
    expect(habitLog.log.date).toBe('2026-12-16');

    const habitsList = (await executeMcpTool('list_habits', {}, ctx)) as {
      date: string;
      habits: Array<{ id: string; todayStatus: string | null }>;
    };
    expect(habitsList.date).toBe('2026-12-16');
    expect(habitsList.habits[0]?.todayStatus).toBe('done');
  });
});
